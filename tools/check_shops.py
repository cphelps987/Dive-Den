"""Checks every shop in assets/data/shops.json against the newest Overture Maps release.
Takes out places marked permanently closed, and flags ones nobody could confirm are open.
Needs pyarrow. GitHub runs it every month (see .github/workflows/shops.yml)."""
import json, os, re, sys, urllib.request
from pathlib import Path
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs

DATA = Path(__file__).resolve().parent.parent / 'assets' / 'data'
BUCKET = 'overturemaps-us-west-2'

def newest():
    with urllib.request.urlopen(f'https://{BUCKET}.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/', timeout=60) as r:
        return max(re.findall(r'release/(\d{4}-\d\d-\d\d\.\d+)/', r.read().decode()))

def fetch(release):
    extra = {'proxy_options': os.environ['HTTPS_PROXY']} if os.environ.get('HTTPS_PROXY') else {}
    if os.environ.get('SSL_CERT_FILE'): extra['tls_ca_file_path'] = os.environ['SSL_CERT_FILE']
    s3, F = fs.S3FileSystem(anonymous=True, region='us-west-2', **extra), pc.field
    box = (F('bbox', 'xmin') > -87.7) & (F('bbox', 'xmin') < -79.9) & (F('bbox', 'ymin') > 24.3) & (F('bbox', 'ymin') < 31.05)
    places = ds.dataset(f'{BUCKET}/release/{release}/theme=places/type=place/', filesystem=s3, format='parquet')
    return {i[:8] + i[-4:]: s for b in places.scanner(columns=['id', 'operating_status'], filter=box).to_batches() for i, s in zip(b['id'].to_pylist(), b['operating_status'].to_pylist())}

def compare(rows, status):
    """Returns the rows to keep and the ones that closed. A row ends with: teaches scuba, not confirmed open."""
    keep, closed = [], []
    for r in rows:
        s = status.get(r[0])
        if s == 'permanently_closed': closed.append(r); continue
        r = r[:10] + [r[10] if len(r) > 10 else 0, 0 if s == 'open' else 1]
        while r[-1] == 0: r.pop()
        keep.append(r)
    return keep, closed

def main():
    release = newest(); status = fetch(release)
    rows = json.loads((DATA / 'shops.json').read_text())
    keep, closed = compare(rows, status)
    gone = [r for r in keep if r[0] not in status]
    # A bad download would look like everything closing at once, so stop and let a person look.
    if len(status) < 100_000 or len(closed) + len(gone) > len(rows) * .2:
        sys.exit(f'Stopped: {len(status)} places read, {len(closed)} closed, {len(gone)} missing. Nothing was changed.')
    (DATA / 'shops.json').write_text('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in keep) + '\n]\n')
    (DATA / 'shops-checked.json').write_text(json.dumps({'date': release[:10]}) + '\n')
    print(f'Checked {len(rows)} shops against {release}. {len(closed)} closed, {sum(len(r) > 11 for r in keep)} not confirmed, {len(gone)} no longer listed.')
    for r in closed: print('Closed:', r[1], r[5])
    for r in gone: print('No longer listed:', r[1], r[5])

if __name__ == '__main__': main()
