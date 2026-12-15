ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS is_beta_tester boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.users.is_beta_tester
  IS 'Privileged beta tester flag. Only service_role/database administration may change it.';

CREATE OR REPLACE FUNCTION public.guard_beta_tester_flag()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_beta_tester := false;
    ELSIF NEW.is_beta_tester IS DISTINCT FROM OLD.is_beta_tester THEN
      RAISE EXCEPTION 'is_beta_tester can only be changed by an administrator'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_beta_tester_flag() FROM PUBLIC;

DROP TRIGGER IF EXISTS users_guard_beta_tester_flag ON public.users;
CREATE TRIGGER users_guard_beta_tester_flag
BEFORE INSERT OR UPDATE OF is_beta_tester
ON public.users
FOR EACH ROW
EXECUTE FUNCTION public.guard_beta_tester_flag();
