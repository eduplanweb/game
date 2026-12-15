REVOKE ALL PRIVILEGES ON TABLE public.users FROM anon, authenticated;

REVOKE ALL PRIVILEGES (
  id, created_at, name, username, psswd, score, stars, hearts,
  class, rank, avatar_url, grade, updated_at, is_beta_tester
) ON TABLE public.users FROM anon, authenticated;

GRANT SELECT (
  id, created_at, name, username, score, stars, hearts,
  class, rank, avatar_url, grade, updated_at, is_beta_tester
) ON TABLE public.users TO anon, authenticated;

GRANT INSERT (
  name, username, score, stars, hearts, class, rank, avatar_url, grade
) ON TABLE public.users TO anon, authenticated;

GRANT UPDATE (
  name, username, score, stars, hearts, class, rank, avatar_url, grade, updated_at
) ON TABLE public.users TO anon, authenticated;
