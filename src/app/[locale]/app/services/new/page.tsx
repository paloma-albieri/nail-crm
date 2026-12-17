import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ServiceEditor } from "../service-editor";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("services") };
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <ServiceEditor serviceId={null} />
    </Suspense>
  );
}
