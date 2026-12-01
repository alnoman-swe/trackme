-- CreateEnum
CREATE TYPE "ReleaseStatus" AS ENUM ('Planned', 'InProgress', 'AtRisk', 'Released', 'Cancelled');

-- CreateEnum
CREATE TYPE "ItemStatus" AS ENUM ('Todo', 'InProgress', 'Review', 'Blocked', 'Done');

-- CreateTable
CREATE TABLE "releases" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "version" TEXT NOT NULL DEFAULT '',
    "goal" TEXT NOT NULL DEFAULT '',
    "status" "ReleaseStatus" NOT NULL DEFAULT 'Planned',
    "owner_id" INTEGER,
    "start_day" DATE,
    "target_day" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "release_items" (
    "id" SERIAL NOT NULL,
    "release_id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" "ItemStatus" NOT NULL DEFAULT 'Todo',
    "assignee_id" INTEGER,
    "due_day" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "release_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "release_items_release_id_idx" ON "release_items"("release_id");

-- CreateIndex
CREATE INDEX "release_items_assignee_id_idx" ON "release_items"("assignee_id");

-- AddForeignKey
ALTER TABLE "releases" ADD CONSTRAINT "releases_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "release_items" ADD CONSTRAINT "release_items_release_id_fkey" FOREIGN KEY ("release_id") REFERENCES "releases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "release_items" ADD CONSTRAINT "release_items_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
