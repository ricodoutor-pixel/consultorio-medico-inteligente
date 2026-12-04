ALTER TABLE public.blog_posts
  ADD COLUMN IF NOT EXISTS reviewer_name text,
  ADD COLUMN IF NOT EXISTS reviewer_crm text,
  ADD COLUMN IF NOT EXISTS sources text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

ALTER TABLE public.blog_posts
  ALTER COLUMN is_published SET DEFAULT false;

CREATE OR REPLACE FUNCTION public.require_blog_review_before_publish()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  content_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    content_changed := true;
  ELSE
    content_changed :=
      NEW.is_published IS DISTINCT FROM OLD.is_published
      OR NEW.title IS DISTINCT FROM OLD.title
      OR NEW.slug IS DISTINCT FROM OLD.slug
      OR NEW.excerpt IS DISTINCT FROM OLD.excerpt
      OR NEW.content IS DISTINCT FROM OLD.content
      OR NEW.sources IS DISTINCT FROM OLD.sources
      OR NEW.reviewer_name IS DISTINCT FROM OLD.reviewer_name
      OR NEW.reviewer_crm IS DISTINCT FROM OLD.reviewer_crm
      OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at;
  END IF;

  IF NEW.is_published IS TRUE AND content_changed AND (
    NULLIF(btrim(NEW.reviewer_name), '') IS NULL
    OR NULLIF(btrim(NEW.reviewer_crm), '') IS NULL
    OR NEW.reviewed_at IS NULL
    OR NEW.reviewed_at > now()
    OR COALESCE(cardinality(NEW.sources), 0) = 0
  ) THEN
    RAISE EXCEPTION 'Published blog posts require a recorded reviewer, CRM, review date, and sources';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS blog_posts_require_review_before_publish ON public.blog_posts;
CREATE TRIGGER blog_posts_require_review_before_publish
  BEFORE INSERT OR UPDATE OF title, slug, excerpt, content, sources, reviewer_name, reviewer_crm, reviewed_at, is_published
  ON public.blog_posts
  FOR EACH ROW
  EXECUTE FUNCTION public.require_blog_review_before_publish();

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

CREATE OR REPLACE FUNCTION public.capture_appointment_completed_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.completed_at IS NOT NULL THEN
    IF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      RAISE EXCEPTION 'appointments.completed_at is immutable';
    END IF;
    NEW.completed_at := OLD.completed_at;
    RETURN NEW;
  END IF;

  IF NEW.completed_at IS NOT NULL THEN
    IF OLD.status IS DISTINCT FROM 'completed' AND NEW.status = 'completed' THEN
      NEW.completed_at := clock_timestamp();
    ELSE
      RAISE EXCEPTION 'appointments.completed_at can only be set on completion';
    END IF;
  ELSIF OLD.status IS DISTINCT FROM 'completed' AND NEW.status = 'completed' THEN
    NEW.completed_at := clock_timestamp();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS appointments_capture_completed_at ON public.appointments;
CREATE TRIGGER appointments_capture_completed_at
  BEFORE UPDATE OF status, completed_at ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.capture_appointment_completed_at();

CREATE TABLE IF NOT EXISTS public.whatsapp_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE CHECK (phone ~ '^[0-9]{10,15}$'),
  optin_recovery boolean NOT NULL DEFAULT false,
  optin_retention boolean NOT NULL DEFAULT false,
  optin_appointment boolean NOT NULL DEFAULT false,
  optin_recovery_at timestamptz,
  optin_retention_at timestamptz,
  optin_appointment_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_preferences_recovery_consent_check
    CHECK (NOT optin_recovery OR optin_recovery_at IS NOT NULL),
  CONSTRAINT whatsapp_preferences_retention_consent_check
    CHECK (NOT optin_retention OR optin_retention_at IS NOT NULL),
  CONSTRAINT whatsapp_preferences_appointment_consent_check
    CHECK (NOT optin_appointment OR optin_appointment_at IS NOT NULL)
);

ALTER TABLE public.whatsapp_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_preferences FROM anon, authenticated;
GRANT ALL ON public.whatsapp_preferences TO service_role;

DROP POLICY IF EXISTS "Service role manages WhatsApp preferences" ON public.whatsapp_preferences;
CREATE POLICY "Service role manages WhatsApp preferences"
  ON public.whatsapp_preferences
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.set_whatsapp_preferences_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS whatsapp_preferences_set_updated_at ON public.whatsapp_preferences;
CREATE TRIGGER whatsapp_preferences_set_updated_at
  BEFORE UPDATE ON public.whatsapp_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_whatsapp_preferences_updated_at();
