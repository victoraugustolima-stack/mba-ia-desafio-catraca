CREATE TABLE tickets (
  id            text PRIMARY KEY,
  event_id      text NOT NULL REFERENCES events (id),
  code          text NOT NULL UNIQUE,
  status        text NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  channel       text NOT NULL CHECK (channel IN ('web', 'partner')),
  -- Só a venda da vitrine tem conta de participante.
  buyer_user_id text REFERENCES users (id) CHECK ((channel = 'web') = (buyer_user_id IS NOT NULL)),
  buyer_email   text NOT NULL,
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  settled_at    timestamptz,
  checked_in_at timestamptz
);

CREATE INDEX tickets_event_status ON tickets (event_id, status);
CREATE INDEX tickets_buyer ON tickets (buyer_user_id);

-- Cobrança em aberto no gateway simulado. Fica no banco para sobreviver a reinício.
CREATE TABLE gateway_charges (
  ticket_id    text PRIMARY KEY REFERENCES tickets (id),
  outcome      text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  respond_at   timestamptz NOT NULL,
  delivered_at timestamptz
);

CREATE INDEX gateway_charges_due ON gateway_charges (respond_at) WHERE delivered_at IS NULL;
