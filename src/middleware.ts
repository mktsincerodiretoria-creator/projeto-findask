import { NextRequest, NextResponse } from "next/server";

// Login das telas do UpSeller (pedidos e custos). Sem FINDASH_PASSWORD definido, ficam bloqueadas.
export const config = { matcher: ["/upseller/:path*", "/api/upseller/:path*"] };

export function middleware(request: NextRequest) {
  const password = process.env.FINDASH_PASSWORD;
  if (!password) {
    return new NextResponse("Defina FINDASH_PASSWORD nas variaveis de ambiente para liberar esta tela.", { status: 503 });
  }
  const header = request.headers.get("authorization") || "";
  if (header.startsWith("Basic ")) {
    try {
      const bytes = Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0));
      const decoded = new TextDecoder().decode(bytes);
      if (decoded.slice(decoded.indexOf(":") + 1) === password) return NextResponse.next();
    } catch {
      // cabecalho invalido: pede a senha de novo
    }
  }
  return new NextResponse("Senha necessaria", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="FinDash", charset="UTF-8"' },
  });
}
