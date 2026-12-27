// Obsolete prototype, not used by the Android app. No scraping or shared credentials.
export async function tratarPedido(_req: Request): Promise<Response> {
 return new Response(JSON.stringify({ok:false,erro:'Endpoint desativado no código. Use a geração local do Comenta Aí.'}),{status:410,headers:{'Content-Type':'application/json'}});
}
Deno.serve(tratarPedido);
