-- Items can have many assignees. A = people.id, B = release_items.id (Prisma implicit many-to-many).
CREATE TABLE "_assigned" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_assigned_AB_pkey" PRIMARY KEY ("A","B")
);

CREATE INDEX "_assigned_B_index" ON "_assigned"("B");

ALTER TABLE "_assigned" ADD CONSTRAINT "_assigned_A_fkey" FOREIGN KEY ("A") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "_assigned" ADD CONSTRAINT "_assigned_B_fkey" FOREIGN KEY ("B") REFERENCES "release_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep everyone's current assignments
INSERT INTO "_assigned" ("A", "B") SELECT "assignee_id", "id" FROM "release_items" WHERE "assignee_id" IS NOT NULL;

ALTER TABLE "release_items" DROP CONSTRAINT "release_items_assignee_id_fkey";

DROP INDEX "release_items_assignee_id_idx";

ALTER TABLE "release_items" DROP COLUMN "assignee_id";
