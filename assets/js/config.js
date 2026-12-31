// signupUrl: leave empty to keep email sign-ups in Supabase (run setup/email-list.sql there once), or paste another service's form address.
//   It must accept a POST with an "email" field and allow requests from this site.
// siteUrl: the public address used in dive invites.
// supabaseUrl and supabaseKey: from your Supabase project (use the publishable key, never the secret one).
//   They switch on the buddy board, messages, reviews and the dive log. Run setup/database.sql there first.
window.DIVE_DEN = {
  signupUrl: '',
  siteUrl: 'https://divedenfl.com/',
  supabaseUrl: 'https://mlbyvgmetaoegdirosfg.supabase.co',
  supabaseKey: 'sb_publishable_pz6T16dwlM5F5kapdqMrsg_JKrACODR'
};
