CREATE TABLE "razorpay_keys" (
	"server" text PRIMARY KEY NOT NULL,
	"key_id" text NOT NULL,
	"secret_box" text NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
