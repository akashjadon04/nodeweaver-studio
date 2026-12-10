import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return getAuth().handler(req);
}

export async function POST(req: Request) {
  return getAuth().handler(req);
}

export async function PATCH(req: Request) {
  return getAuth().handler(req);
}

export async function PUT(req: Request) {
  return getAuth().handler(req);
}

export async function DELETE(req: Request) {
  return getAuth().handler(req);
}
