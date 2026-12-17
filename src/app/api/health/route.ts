/** Liveness probe. Exposes no configuration or secrets. */
export function GET() {
  return Response.json({ status: "ok", service: "nail-crm" }, { headers: { "Cache-Control": "no-store" } });
}
