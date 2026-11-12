import { jsonOk } from "@/lib/http";
import { MODEL } from "@/lib/model-info";

export const dynamic = "force-dynamic";

/** Platform liveness (does not touch the upstream model server). */
export async function GET() {
  return jsonOk({
    status: "ok",
    service: "qriosera-platform",
    model: MODEL.id,
    time: new Date().toISOString(),
  });
}
