CREATE TYPE "user_role" AS ENUM ('SUPPLIER', 'OPERATOR');

CREATE TYPE "invoice_status" AS ENUM ('AVAILABLE', 'BLOCKED', 'NEGOTIATED');

CREATE TYPE "negotiation_status" AS ENUM ('QUOTED', 'CONFIRMED', 'DISBURSING', 'DISBURSED', 'DISBURSEMENT_FAILED', 'CANCELLED', 'CLOSED', 'EXPIRED');

CREATE TYPE "credit_movement_type" AS ENUM ('RESERVE', 'RELEASE', 'USE');

CREATE TYPE "disbursement_outcome" AS ENUM ('SUCCEEDED', 'TRANSIENT_ERROR', 'PERMANENT_REJECTION', 'UNKNOWN');

CREATE TABLE "supplier" (
    "id" VARCHAR(20) NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "supplier_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "payer" (
    "id" VARCHAR(20) NOT NULL,
    "name" VARCHAR(120) NOT NULL,

    CONSTRAINT "payer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "user_account" (
    "id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "user_role" NOT NULL,
    "supplier_id" VARCHAR(20),

    CONSTRAINT "user_account_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "credit_line" (
    "payer_id" VARCHAR(20) NOT NULL,
    "limit_amount" DECIMAL(14,2) NOT NULL,
    "reserved_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "used_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "credit_line_pkey" PRIMARY KEY ("payer_id")
);

CREATE TABLE "credit_movement" (
    "id" BIGSERIAL NOT NULL,
    "payer_id" VARCHAR(20) NOT NULL,
    "negotiation_id" UUID NOT NULL,
    "type" "credit_movement_type" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reserved_after" DECIMAL(14,2) NOT NULL,
    "used_after" DECIMAL(14,2) NOT NULL,
    "actor" VARCHAR(64) NOT NULL,
    "correlation_id" VARCHAR(64) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "credit_movement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "rate_tier" (
    "min_term_days" INTEGER NOT NULL,
    "max_term_days" INTEGER NOT NULL,
    "annual_rate" DECIMAL(6,4) NOT NULL,

    CONSTRAINT "rate_tier_pkey" PRIMARY KEY ("min_term_days")
);

CREATE TABLE "holiday" (
    "date" DATE NOT NULL,

    CONSTRAINT "holiday_pkey" PRIMARY KEY ("date")
);

CREATE TABLE "invoice" (
    "id" VARCHAR(20) NOT NULL,
    "supplier_id" VARCHAR(20) NOT NULL,
    "payer_id" VARCHAR(20) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "due_date" DATE NOT NULL,
    "status" "invoice_status" NOT NULL DEFAULT 'AVAILABLE',

    CONSTRAINT "invoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "negotiation" (
    "id" UUID NOT NULL,
    "supplier_id" VARCHAR(20) NOT NULL,
    "payer_id" VARCHAR(20) NOT NULL,
    "status" "negotiation_status" NOT NULL DEFAULT 'QUOTED',
    "value_date" DATE NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "total_discount" DECIMAL(14,2) NOT NULL,
    "total_fee" DECIMAL(14,2) NOT NULL,
    "total_net" DECIMAL(14,2) NOT NULL,
    "quoted_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "payment_reference" VARCHAR(64) NOT NULL,
    "treasury_payment_id" VARCHAR(64),

    CONSTRAINT "negotiation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "negotiation_invoice" (
    "negotiation_id" UUID NOT NULL,
    "invoice_id" VARCHAR(20) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "term_days" INTEGER NOT NULL,
    "annual_rate" DECIMAL(6,4) NOT NULL,
    "discount" DECIMAL(14,2) NOT NULL,
    "fee" DECIMAL(14,2) NOT NULL,
    "net" DECIMAL(14,2) NOT NULL,
    "reserved_at" TIMESTAMPTZ(3),
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "negotiation_invoice_pkey" PRIMARY KEY ("negotiation_id","invoice_id")
);

CREATE TABLE "negotiation_event" (
    "id" BIGSERIAL NOT NULL,
    "negotiation_id" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "from_status" "negotiation_status",
    "to_status" "negotiation_status",
    "actor" VARCHAR(64) NOT NULL,
    "correlation_id" VARCHAR(64) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT clock_timestamp(),

    CONSTRAINT "negotiation_event_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "idempotency_record" (
    "actor_id" UUID NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "response_status" INTEGER,
    "response_body" JSON,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "idempotency_record_pkey" PRIMARY KEY ("actor_id","idempotency_key")
);

CREATE TABLE "outbox_message" (
    "id" UUID NOT NULL,
    "negotiation_id" UUID NOT NULL,
    "available_at" TIMESTAMPTZ(3) NOT NULL,
    "processed_at" TIMESTAMPTZ(3),
    "lease_expires_at" TIMESTAMPTZ(3),
    "correlation_id" VARCHAR(64) NOT NULL,

    CONSTRAINT "outbox_message_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "disbursement_attempt" (
    "id" UUID NOT NULL,
    "negotiation_id" UUID NOT NULL,
    "cycle" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "outcome" "disbursement_outcome",
    "lease_expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "disbursement_attempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "treasury_payment" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(64) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "executed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "treasury_payment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_account_email_key" ON "user_account"("email");

CREATE INDEX "credit_movement_negotiation_id_idx" ON "credit_movement"("negotiation_id");

CREATE INDEX "credit_movement_payer_id_idx" ON "credit_movement"("payer_id");

CREATE UNIQUE INDEX "rate_tier_max_term_days_key" ON "rate_tier"("max_term_days");

CREATE INDEX "invoice_supplier_id_id_idx" ON "invoice"("supplier_id", "id");

CREATE INDEX "invoice_payer_id_idx" ON "invoice"("payer_id");

CREATE UNIQUE INDEX "negotiation_payment_reference_key" ON "negotiation"("payment_reference");

CREATE UNIQUE INDEX "negotiation_treasury_payment_id_key" ON "negotiation"("treasury_payment_id");

CREATE INDEX "negotiation_supplier_id_quoted_at_id_idx" ON "negotiation"("supplier_id", "quoted_at", "id");

CREATE INDEX "negotiation_status_quoted_at_id_idx" ON "negotiation"("status", "quoted_at", "id");

CREATE INDEX "negotiation_event_negotiation_id_id_idx" ON "negotiation_event"("negotiation_id", "id");

CREATE INDEX "idempotency_record_expires_at_idx" ON "idempotency_record"("expires_at");

CREATE INDEX "outbox_message_negotiation_id_idx" ON "outbox_message"("negotiation_id");

CREATE UNIQUE INDEX "disbursement_attempt_negotiation_id_cycle_number_key" ON "disbursement_attempt"("negotiation_id", "cycle", "number");

CREATE UNIQUE INDEX "treasury_payment_reference_key" ON "treasury_payment"("reference");

ALTER TABLE "user_account" ADD CONSTRAINT "user_account_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_line" ADD CONSTRAINT "credit_line_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_movement" ADD CONSTRAINT "credit_movement_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "credit_line"("payer_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "credit_movement" ADD CONSTRAINT "credit_movement_negotiation_id_fkey" FOREIGN KEY ("negotiation_id") REFERENCES "negotiation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoice" ADD CONSTRAINT "invoice_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invoice" ADD CONSTRAINT "invoice_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "negotiation" ADD CONSTRAINT "negotiation_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "negotiation" ADD CONSTRAINT "negotiation_payer_id_fkey" FOREIGN KEY ("payer_id") REFERENCES "payer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "negotiation_invoice" ADD CONSTRAINT "negotiation_invoice_negotiation_id_fkey" FOREIGN KEY ("negotiation_id") REFERENCES "negotiation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "negotiation_invoice" ADD CONSTRAINT "negotiation_invoice_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "negotiation_event" ADD CONSTRAINT "negotiation_event_negotiation_id_fkey" FOREIGN KEY ("negotiation_id") REFERENCES "negotiation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "idempotency_record" ADD CONSTRAINT "idempotency_record_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user_account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "outbox_message" ADD CONSTRAINT "outbox_message_negotiation_id_fkey" FOREIGN KEY ("negotiation_id") REFERENCES "negotiation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "disbursement_attempt" ADD CONSTRAINT "disbursement_attempt_negotiation_id_fkey" FOREIGN KEY ("negotiation_id") REFERENCES "negotiation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "user_account"
    ADD CONSTRAINT "user_account_supplier_check" CHECK (("role" = 'SUPPLIER') = ("supplier_id" IS NOT NULL));

ALTER TABLE "credit_line"
    ADD CONSTRAINT "credit_line_limit_check" CHECK ("limit_amount" >= 0),
    ADD CONSTRAINT "credit_line_reserved_check" CHECK ("reserved_amount" >= 0),
    ADD CONSTRAINT "credit_line_used_check" CHECK ("used_amount" >= 0),
    ADD CONSTRAINT "credit_line_available_check" CHECK ("reserved_amount" + "used_amount" <= "limit_amount");

ALTER TABLE "credit_movement"
    ADD CONSTRAINT "credit_movement_amount_check" CHECK ("amount" > 0);

ALTER TABLE "rate_tier"
    ADD CONSTRAINT "rate_tier_range_check" CHECK ("min_term_days" <= "max_term_days");

ALTER TABLE "invoice"
    ADD CONSTRAINT "invoice_amount_check" CHECK ("amount" > 0);

ALTER TABLE "negotiation"
    ADD CONSTRAINT "negotiation_net_check" CHECK ("total_net" > 0 AND "total_net" = "total_amount" - "total_discount" - "total_fee");

ALTER TABLE "negotiation_invoice"
    ADD CONSTRAINT "negotiation_invoice_net_check" CHECK ("net" > 0 AND "net" = "amount" - "discount" - "fee"),
    ADD CONSTRAINT "negotiation_invoice_release_check" CHECK ("released_at" IS NULL OR "reserved_at" IS NOT NULL);

ALTER TABLE "disbursement_attempt"
    ADD CONSTRAINT "disbursement_attempt_cycle_check" CHECK ("cycle" >= 1),
    ADD CONSTRAINT "disbursement_attempt_number_check" CHECK ("number" BETWEEN 1 AND 3);

ALTER TABLE "treasury_payment"
    ADD CONSTRAINT "treasury_payment_amount_check" CHECK ("amount" > 0);

CREATE UNIQUE INDEX "negotiation_invoice_active_key" ON "negotiation_invoice"("invoice_id")
    WHERE "reserved_at" IS NOT NULL AND "released_at" IS NULL;

CREATE UNIQUE INDEX "disbursement_attempt_open_key" ON "disbursement_attempt"("negotiation_id")
    WHERE "outcome" IS NULL;

CREATE INDEX "outbox_message_pending_idx" ON "outbox_message"("available_at")
    WHERE "processed_at" IS NULL;

CREATE FUNCTION "reject_audit_change"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Audit rows cannot be changed or removed: % on %', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "credit_movement_reject_change" BEFORE UPDATE OR DELETE ON "credit_movement"
    FOR EACH ROW EXECUTE FUNCTION "reject_audit_change"();

CREATE TRIGGER "credit_movement_reject_truncate" BEFORE TRUNCATE ON "credit_movement"
    FOR EACH STATEMENT EXECUTE FUNCTION "reject_audit_change"();

CREATE TRIGGER "negotiation_event_reject_change" BEFORE UPDATE OR DELETE ON "negotiation_event"
    FOR EACH ROW EXECUTE FUNCTION "reject_audit_change"();

CREATE TRIGGER "negotiation_event_reject_truncate" BEFORE TRUNCATE ON "negotiation_event"
    FOR EACH STATEMENT EXECUTE FUNCTION "reject_audit_change"();
