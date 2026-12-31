CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- New table Article
CREATE TABLE IF NOT EXISTS "Article" (
  id            String   @id @default('gen_random_uuid()')
  slug          String   @unique
  title         String
  excerpt       String
  body          Text?
  coverUrl      String?
  category      String   @default("news")
  publishedAt   TIMESTAMP WITH TIME ZONE DEFAULT now()
  updatedAt     TIMESTAMP WITH TIME ZONE DEFAULT now()
  author        String?
  deviceId      String?
  device       Device?
  createdAt     TIMESTAMP WITH TIME ZONE DEFAULT now()
  updatedAt     TIMESTAMP WITH TIME ZONE DEFAULT now()

);

-- New table Review linked to Device
CREATE TABLE IF NOT EXISTS "Review" (
  id            String           @id @default('gen_random_uuid()')
  deviceId      String           @unique
  device        Device?
  scoreDesign  Float
  scoreDisplay  Float
  scorePerf     Float
  scoreCamera   Float
  scoreBattery  Float
  scoreSoftware Float
  scoreOverall  Float
  pros          Text[]
  cons          Text[]
  verdict       Text
  reviewedAt    TIMESTAMP WITH TIME ZONE DEFAULT now()

);
