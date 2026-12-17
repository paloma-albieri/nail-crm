import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ServiceEditor } from "../service-editor";

export async function generateMetadata() {
  const t = await getTranslations("nav");
  return { title: t("services") };
}

type Params = Promise<{ id: string }>;

export default function Page({ params }: { params: Params }) {
  return (
    <Suspense fallback={<Skeleton className="mx-auto h-[40rem] max-w-3xl" />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Params }) {
  return <ServiceEditor serviceId={(await params).id} />;
}
