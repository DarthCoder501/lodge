import { requireUser } from "../../../identity/session.ts";
import { ensureSync, loadDesk } from "../../../lodge/store.ts";
import { ApplicationsDesk } from "./filters.tsx";

export default async function ApplicationsPage() {
  const user = await requireUser();
  await ensureSync(user.id);
  const desk = await loadDesk(user.id);
  return <ApplicationsDesk desk={desk} />;
}
