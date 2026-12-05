-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- CreateTable
CREATE TABLE "UserProfile" (
    "user_id" UUID NOT NULL,
    "user_name" VARCHAR(80) NOT NULL,
    "age" INTEGER,
    "height" DOUBLE PRECISION,
    "weight" DOUBLE PRECISION,
    "gender" VARCHAR(10),
    "goal_id" VARCHAR(20),
    "bmi" DOUBLE PRECISION,
    "bmr" INTEGER,
    "target_calories" INTEGER,
    "target_protein" INTEGER,
    "target_carbs" INTEGER,
    "target_fat" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "Login" (
    "login_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "suspended" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Login_pkey" PRIMARY KEY ("login_id")
);

-- CreateTable
CREATE TABLE "Meals" (
    "meal_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "meal_name" VARCHAR(150) NOT NULL,
    "calories" DOUBLE PRECISION NOT NULL,
    "protein" DOUBLE PRECISION NOT NULL,
    "carbs" DOUBLE PRECISION NOT NULL,
    "fat" DOUBLE PRECISION NOT NULL,
    "logged_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "image_uri" TEXT,

    CONSTRAINT "Meals_pkey" PRIMARY KEY ("meal_id")
);

-- CreateTable
CREATE TABLE "Streaks" (
    "user_id" UUID NOT NULL,
    "current_streak" INTEGER NOT NULL DEFAULT 0,
    "longest_streak" INTEGER NOT NULL DEFAULT 0,
    "last_log_date" TIMESTAMPTZ(3),

    CONSTRAINT "Streaks_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "Trophies" (
    "trophy_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "unlocked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Trophies_pkey" PRIMARY KEY ("trophy_id")
);

-- CreateTable
CREATE TABLE "Summaries" (
    "summary_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "week_start" TIMESTAMPTZ(3) NOT NULL,
    "language" VARCHAR(10) NOT NULL,
    "summary_text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Summaries_pkey" PRIMARY KEY ("summary_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Login_user_id_key" ON "Login"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "Login_email_key" ON "Login"("email");

-- CreateIndex
CREATE INDEX "Meals_user_id_logged_at_idx" ON "Meals"("user_id", "logged_at");

-- CreateIndex
CREATE UNIQUE INDEX "Trophies_user_id_code_key" ON "Trophies"("user_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Summaries_user_id_week_start_language_key" ON "Summaries"("user_id", "week_start", "language");

-- AddForeignKey
ALTER TABLE "Login" ADD CONSTRAINT "Login_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "UserProfile"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meals" ADD CONSTRAINT "Meals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "UserProfile"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Streaks" ADD CONSTRAINT "Streaks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "UserProfile"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trophies" ADD CONSTRAINT "Trophies_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "UserProfile"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Summaries" ADD CONSTRAINT "Summaries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "UserProfile"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- PostgreSQL checks also protect rows written outside the API.
ALTER TABLE "Login" ADD CONSTRAINT "Login_email_normalized"
  CHECK ("email" = lower(btrim("email")));

ALTER TABLE "Meals" ADD CONSTRAINT "Meals_macros_nonnegative_finite"
  CHECK (
    "calories" >= 0 AND "calories" < 'Infinity'::double precision
    AND "protein" >= 0 AND "protein" < 'Infinity'::double precision
    AND "carbs" >= 0 AND "carbs" < 'Infinity'::double precision
    AND "fat" >= 0 AND "fat" < 'Infinity'::double precision
  );

ALTER TABLE "Streaks" ADD CONSTRAINT "Streaks_counts_ordered"
  CHECK ("current_streak" >= 0 AND "longest_streak" >= "current_streak");

-- API routes check user ownership. These tables remain private to the
-- schema owner used by the backend, with no policies for Data API roles.
ALTER TABLE "UserProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Login" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Meals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Streaks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Trophies" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Summaries" ENABLE ROW LEVEL SECURITY;
