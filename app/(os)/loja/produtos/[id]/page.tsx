import { EditorPage } from "../EditorPage";

export const metadata = { title: "Loja · Produto" };

export default async function Produto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return <EditorPage id={decodeURIComponent(id)} saved={sp.salvo} />;
}
