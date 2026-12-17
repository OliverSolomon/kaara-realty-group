import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/admin";
import FormEditor from "./FormEditor";

export const metadata = { title: "Form · Kaara" };

export default async function FormPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin("leads");
  const { id } = await params;
  return (
    <Suspense>
      <FormEditor id={id} />
    </Suspense>
  );
}
