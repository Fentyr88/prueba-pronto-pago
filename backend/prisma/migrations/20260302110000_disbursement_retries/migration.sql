ALTER TABLE "disbursement_attempt" ADD COLUMN "unanswered_lookups" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "disbursement_attempt"
    ADD CONSTRAINT "disbursement_attempt_unanswered_lookups_check" CHECK ("unanswered_lookups" BETWEEN 0 AND 3);

ALTER TABLE "outbox_message" ADD COLUMN "pay_on" DATE;
