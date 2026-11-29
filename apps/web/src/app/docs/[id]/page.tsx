import { DocEditor } from '@/components/DocEditor';

interface DocPageProps {
  params: Promise<{ id: string }>;
}

export default async function DocPage({ params }: DocPageProps) {
  const { id } = await params;
  return <DocEditor documentId={id} />;
}
