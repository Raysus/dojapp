-- The signup list is the martial art. Several styles can share one art.
ALTER TABLE "Style" ADD COLUMN "art" TEXT NOT NULL DEFAULT '';

UPDATE "Style" SET "art" = 'Karate' WHERE "name" IN ('Shotokan', 'Goju-ryu', 'Kyokushin', 'Isshinryu');
UPDATE "Style" SET "art" = 'Taekwondo' WHERE "name" IN ('Taekwondo WT', 'Taekwondo ITF');
UPDATE "Style" SET "art" = 'Kung fu' WHERE "name" = 'Wushu (Duanwei)';
UPDATE "Style" SET "art" = "name" WHERE "art" = '';
