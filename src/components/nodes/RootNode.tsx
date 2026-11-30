import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { HardDrive } from 'lucide-react';

export interface RootNodeData {
  title: string;
  subtitle: string;
  [key: string]: unknown; // required by @xyflow/react Node<Data> constraint
}

export type RootNodeType = Node<RootNodeData, 'rootNode'>;

/** 병렬 실행 마인드맵의 중심 노드 — 증거 이미지에서 각 분석 단계가 파생됨 */
export default function RootNode({ data }: NodeProps<RootNodeType>) {
  return (
    <div className="relative w-[220px] bg-f-surface rounded-[10px] border border-f-border2 shadow-popover px-3 py-2.5">
      <Handle id="out-right" type="source" position={Position.Right} />
      <Handle id="out-left" type="source" position={Position.Left} />
      <div className="flex items-center gap-2">
        <span className="w-7 h-7 rounded bg-f-surface2 flex items-center justify-center text-f-t3 shrink-0">
          <HardDrive size={14} />
        </span>
        <div className="min-w-0">
          <div className="text-[11.5px] font-medium text-f-t1 truncate" title={data.title}>{data.title}</div>
          <div className="text-[10.5px] text-f-t4 truncate" title={data.subtitle}>{data.subtitle}</div>
        </div>
      </div>
    </div>
  );
}
