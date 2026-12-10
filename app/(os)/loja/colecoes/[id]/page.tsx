import { CollectionPage } from "../EditorPage";

export const metadata = { title: "Loja · Coleção" };

export default async function Colecao({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  return <CollectionPage id={decodeURIComponent(id)} saved={sp.salvo} />;
}
