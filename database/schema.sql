CREATE TABLE IF NOT EXISTS user_profiles (
  user_id uuid PRIMARY KEY,
  phone_number text NOT NULL,
  gender text,
  profile_image_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS gender text;

CREATE TABLE IF NOT EXISTS chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL DEFAULT 'New chat',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  is_pinned boolean NOT NULL DEFAULT false
);

ALTER TABLE public.chat_conversations
  ADD COLUMN IF NOT EXISTS is_pinned boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS chat_conversations_user_updated_idx
  ON chat_conversations (user_id, updated_at);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL,
  content text NOT NULL,
  attachment_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_messages_conversation_created_idx
  ON chat_messages (conversation_id, created_at);

CREATE TABLE IF NOT EXISTS agent_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  conversation_id uuid,
  message_id uuid,
  event_type text NOT NULL,
  status text NOT NULL DEFAULT 'completed',
  summary text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS agent_activity_user_created_idx
  ON agent_activity (user_id, created_at);

CREATE TABLE IF NOT EXISTS candidate_portfolios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  title text NOT NULL,
  theme_color text NOT NULL DEFAULT '#b85e42',
  portfolio_template text NOT NULL DEFAULT 'gemini-editorial',
  location text,
  summary text NOT NULL,
  experience jsonb NOT NULL DEFAULT '[]'::jsonb,
  skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  education jsonb NOT NULL DEFAULT '[]'::jsonb,
  highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
  photo_path text,
  published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS candidate_portfolios_owner_created_idx
  ON candidate_portfolios (owner_user_id, created_at);

CREATE TABLE IF NOT EXISTS membership_plans (
  code text PRIMARY KEY,
  display_name text NOT NULL,
  description text NOT NULL DEFAULT '',
  monthly_price numeric(10, 2),
  yearly_price numeric(10, 2),
  currency text NOT NULL DEFAULT 'INR',
  monthly_chat_limit integer NOT NULL,
  monthly_portfolio_limit integer NOT NULL,
  monthly_document_limit integer NOT NULL,
  monthly_image_limit integer NOT NULL,
  monthly_resume_limit integer NOT NULL DEFAULT 0,
  allow_chat_access boolean NOT NULL DEFAULT true,
  allow_portfolio_builder boolean NOT NULL DEFAULT true,
  allow_document_analysis boolean NOT NULL DEFAULT true,
  allow_image_generation boolean NOT NULL DEFAULT true,
  allow_file_uploads boolean NOT NULL DEFAULT false,
  allow_advanced_models boolean NOT NULL DEFAULT false,
  allow_agent_tools boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS portfolio_templates (
  code text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  layout jsonb NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS membership_plan_portfolio_templates (
  plan_code text NOT NULL,
  template_code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_code, template_code)
);

CREATE TABLE IF NOT EXISTS memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  plan_code text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  billing_interval text NOT NULL DEFAULT 'manual',
  razorpay_subscription_id text,
  stripe_customer_id text,
  stripe_subscription_id text,
  updated_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS memberships_plan_status_idx
  ON memberships (plan_code, status);

CREATE TABLE IF NOT EXISTS razorpay_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  razorpay_payment_id text NOT NULL UNIQUE,
  razorpay_event_id text UNIQUE,
  user_id uuid NOT NULL,
  subscription_id text NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  status text NOT NULL,
  event_type text NOT NULL,
  provider_created_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS razorpay_payments_user_created_idx
  ON razorpay_payments (user_id, created_at);

CREATE TABLE IF NOT EXISTS razorpay_plan_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_code text NOT NULL,
  billing_interval text NOT NULL,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  razorpay_plan_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS razorpay_plan_mappings_plan_price_unique
  ON razorpay_plan_mappings (plan_code, billing_interval, amount_minor, currency);

CREATE UNIQUE INDEX IF NOT EXISTS razorpay_plan_mappings_razorpay_plan_id_key
  ON razorpay_plan_mappings (razorpay_plan_id);

CREATE TABLE IF NOT EXISTS membership_usage (
  user_id uuid NOT NULL,
  period_start date NOT NULL,
  metric text NOT NULL,
  usage_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, period_start, metric)
);

INSERT INTO membership_plans (
  code, display_name, description, monthly_price, yearly_price, currency,
  monthly_chat_limit, monthly_portfolio_limit, monthly_document_limit,
  monthly_image_limit, monthly_resume_limit, allow_chat_access,
  allow_portfolio_builder, allow_document_analysis, allow_image_generation,
  allow_file_uploads, allow_advanced_models, allow_agent_tools
) VALUES (
  'FREE', 'Free', 'Try AI chat and create one portfolio each month.', NULL, NULL, 'INR',
  20, 1, 0, 0, 0, true, true, false, false, false, false, false
) ON CONFLICT (code) DO NOTHING;

INSERT INTO membership_plans (
  code, display_name, description, monthly_price, yearly_price, currency,
  monthly_chat_limit, monthly_portfolio_limit, monthly_document_limit,
  monthly_image_limit, monthly_resume_limit, allow_chat_access,
  allow_portfolio_builder, allow_document_analysis, allow_image_generation,
  allow_file_uploads, allow_advanced_models, allow_agent_tools, is_active
) VALUES
  (
    'PRO', 'PRO', 'Advanced AI models, file uploads, and document analysis.',
    119, 1428, 'INR', 1000, 12, 40, 100, 12,
    true, true, true, true, true, true, true, true
  ),
  (
    'PREMIUM', 'PREMIUM', 'Expanded limits and full access to the Infinity Coders AI workspace.',
    399, 4788, 'INR', 5000, 100, 500, 500, 100,
    true, true, true, true, true, true, true, false
  )
ON CONFLICT (code) DO NOTHING;
