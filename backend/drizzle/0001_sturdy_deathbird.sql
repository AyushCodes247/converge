CREATE TYPE "public"."account_status" AS ENUM('active', 'pending_verification', 'suspended');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "account_status" "account_status" NOT NULL;