'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Edge,
  type Node,
  type NodeTypes,
  type NodeMouseHandler,
  BackgroundVariant,
  MarkerType,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import WorkflowNode, { type WorkflowNodeType } from './nodes/WorkflowNode';
import { api } from '@/lib/api';
import type { PlanStep, StepRun, WorkflowNodeData } from '@/types';
import { GitBranch } from 'lucide-react';
import { useTheme } from '@/hooks/useTheme';

const nodeTypes: NodeTypes = { workflowNode: WorkflowNode };

// React Flow는 색상 props로 raw 문자열을 요구하므로, 테마에 따라 토큰 값을 동기화한다.
const LIGHT_CANVAS_COLORS = {
  dot: '#e4e4e7',
  miniMapBg: '#ffffff',
  miniMapBorder: '#e4e4e7',
  edgeIdle: '#d4d4d8',
  edgeActive: '#2563eb',
  nodeRunning:  '#2563eb',
  nodeDone:     '#d4d4d8',
  nodeApproved: '#16a34a',
  nodeIdle:     '#e4e4e7',
  miniMapMask:  'rgba(17,24,39,0.04)',
} as const;

const DARK_CANVAS_COLORS = {
  dot: '#2a2a30',
  miniMapBg: '#141418',
  miniMapBorder: '#2a2a30',
  edgeIdle: '#3a3a42',
  edgeActive: '#60a5fa',
  nodeRunning:  '#60a5fa',
  nodeDone:     '#3a3a42',
  nodeApproved: '#4ade80',
  nodeIdle:     '#2a2a30',
  miniMapMask:  'rgba(0,0,0,0.32)',
} as const;

interface Props {
  editablePlan: PlanStep[];
  workflowState: string;
  activeStep: number;
  selectedNode: number | null;
  onSelectNode: (idx: number) => void;
  dfxmlFragments?: Record<number, string>;
  stepRuns?: Record<number, StepRun>;
  caseTitle?: string;
  caseId?: string;
}

const COL_GAP = 380;
const ROW_GAP = 150;
const ORIGIN = { x: 40, y: 80 };

/**
 * 기본 노드 배치.
 * 순차 실행: 계획 순서대로 가로 체인.
 * 병렬 실행: 처음 계획된 단계는 한 열에 세로로 쌓고(동시 실행),
 * 실행 중 추가된 후속 단계는 그 오른쪽에 순차 체인으로 잇는다.
 */
function defaultPosition(plan: PlanStep[], i: number, parallel: boolean): { x: number; y: number } {
  if (!parallel) return { x: ORIGIN.x + i * COL_GAP, y: ORIGIN.y };
  const baseCount = plan.filter(p => !p.isFollowup).length;
  if (!plan[i]?.isFollowup) return { x: ORIGIN.x, y: ORIGIN.y + i * ROW_GAP };
  const order = plan.slice(0, i).filter(p => p.isFollowup).length;
  return {
    x: ORIGIN.x + (order + 1) * COL_GAP,
    y: ORIGIN.y + (Math.max(baseCount, 1) - 1) * ROW_GAP / 2,
  };
}

/** 병렬: 각 계획 단계 → 첫 후속 단계(합류) → 후속 체인. 순차: i → i+1 */
function buildEdgePairs(plan: PlanStep[], parallel: boolean): Array<[number, number]> {
  if (!parallel) return plan.slice(0, -1).map((_s, i) => [i, i + 1]);
  const base = plan.map((p, i) => (p.isFollowup ? -1 : i)).filter(i => i >= 0);
  const followups = plan.map((p, i) => (p.isFollowup ? i : -1)).filter(i => i >= 0);
  if (!followups.length) return [];
  return [
    ...base.map(b => [b, followups[0]] as [number, number]),
    ...followups.slice(0, -1).map((f, k) => [f, followups[k + 1]] as [number, number]),
  ];
}

export default function WorkflowCanvas({
  editablePlan, workflowState, activeStep, selectedNode, onSelectNode, dfxmlFragments, stepRuns, caseTitle, caseId,
}: Props) {
  const { theme } = useTheme();
  const CANVAS_COLORS = theme === 'dark' ? DARK_CANVAS_COLORS : LIGHT_CANVAS_COLORS;

  // 백엔드 실행 방식(병렬/순차)에 맞춰 레이아웃 결정
  const [parallel, setParallel] = useState(false);
  useEffect(() => {
    api.getExecutionOptions()
      .then(opt => setParallel(opt.parallel))
      .catch(e => console.error('getExecutionOptions failed:', e));
  }, []);

  const miniMapNodeColor = useCallback(
    (node: Node): string => {
      const status = (node.data as WorkflowNodeData | undefined)?.nodeStatus;
      switch (status) {
        case 'running':  return CANVAS_COLORS.nodeRunning;
        case 'done':     return CANVAS_COLORS.nodeDone;
        case 'approved': return CANVAS_COLORS.nodeApproved;
        default:         return CANVAS_COLORS.nodeIdle;
      }
    },
    [CANVAS_COLORS]
  );

  const miniMapStyle = useMemo(
    () => ({
      background: CANVAS_COLORS.miniMapBg,
      border: `1px solid ${CANVAS_COLORS.miniMapBorder}`,
      borderRadius: 6,
      boxShadow: '0 1px 2px rgba(0,0,0,0.12)',
    }),
    [CANVAS_COLORS]
  );

  const getNodeStatus = useCallback(
    (i: number): WorkflowNodeData['nodeStatus'] => {
      // 노드별 실행 결과가 있으면 그것을 우선한다 (정지/새로고침 후에도 완료 표시 유지)
      const runStatus = stepRuns?.[i]?.status?.toLowerCase();
      if (runStatus === 'success' || runStatus === 'done' || runStatus === 'completed') return 'done';
      if (runStatus === 'running') return 'running';

      if (workflowState === 'done') return 'done';
      // 병렬 실행은 activeStep 순서로 완료 여부를 추정할 수 없으므로 실행 결과만 신뢰
      if (parallel) return 'approved';
      if (workflowState === 'running' && i < activeStep) return 'done';
      if (workflowState === 'running' && i === activeStep) return 'running';
      return 'approved';
    },
    [workflowState, activeStep, stepRuns, parallel]
  );

  const buildNodeData = useCallback(
    (item: PlanStep, i: number): WorkflowNodeData => ({
      title: item.name,
      tool: item.mcp,
      nodeStatus: getNodeStatus(i),
      nodeIdx: i,
      isSelected: selectedNode === i,
      dfxml: { name: item.name, xml: dfxmlFragments?.[i] ?? '' },
      caseTitle: caseTitle ?? '',
      onSelect: onSelectNode,
      purpose: item.purpose,
      hints: item.hints,
      run: stepRuns?.[i],
    }),
    [getNodeStatus, selectedNode, onSelectNode, dfxmlFragments, stepRuns, caseTitle]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<WorkflowNodeType>([]);

  const [edges, setEdges] = useEdgesState<Edge>([]);

  // 캔버스 최신 노드/엣지를 ref로 미러링 (드래그 저장 시 최신값 읽기)
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const edgesRef = useRef(edges);
  edgesRef.current = edges;

  // DB에 저장된 노드 위치 (node_id -> 좌표). 케이스 전환 시 로드.
  const savedPosRef = useRef<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    savedPosRef.current = {};
    if (!caseId) return;
    let cancelled = false;
    api.getWorkflow(caseId)
      .then(wf => {
        if (cancelled) return;
        const m: Record<string, { x: number; y: number }> = {};
        for (const n of wf.nodes) m[n.node_id] = { x: n.x, y: n.y };
        savedPosRef.current = m;
        // 이미 그려진 노드가 있으면 저장 위치를 즉시 반영
        setNodes(prev => prev.map(node => (m[node.id] ? { ...node, position: m[node.id] } : node)));
      })
      .catch(e => console.error('getWorkflow failed:', e));
    return () => { cancelled = true; };
  }, [caseId, setNodes]);

  // 드래그 종료 시 현재 노드/엣지를 통째로 저장
  const handleNodeDragStop = useCallback(() => {
    if (!caseId) return;
    api.saveWorkflow(caseId, {
      nodes: nodesRef.current.map(n => ({
        node_id: n.id,
        x: n.position.x,
        y: n.position.y,
        label: (n.data as WorkflowNodeData).title,
        node_type: 'workflowNode',
        status: (n.data as WorkflowNodeData).nodeStatus,
      })),
      edges: edgesRef.current.map(e => ({
        edge_id: e.id,
        source_node: e.source,
        target_node: e.target,
      })),
    }).catch(e => console.error('saveWorkflow failed:', e));
  }, [caseId]);

  // editablePlan이 변경되면 노드 수가 달라질 수 있으므로 위치 포함 재생성
  useEffect(() => {
    setNodes(prev => {
      if (prev.length !== editablePlan.length) {
        // 노드 수 변경 → 저장된 위치가 있으면 사용, 없으면 기본 배치
        return editablePlan.map((item, i) => ({
          id: `node-${i}`,
          type: 'workflowNode' as const,
          position: savedPosRef.current[`node-${i}`] ?? defaultPosition(editablePlan, i, parallel),
          data: buildNodeData(item, i),
        }));
      }
      // 노드 수 동일 → 기존 위치(드래그 위치)를 유지하면서 data만 갱신
      return prev.map((node, i) => ({
        ...node,
        data: buildNodeData(editablePlan[i], i),
      }));
    });
  }, [editablePlan, buildNodeData, setNodes, parallel]);

  // 실행 방식이 바뀌면(설정 로드 완료 등) 저장 위치가 없는 노드만 기본 배치로 재정렬
  useEffect(() => {
    setNodes(prev => prev.map((node, i) => (
      savedPosRef.current[node.id] ? node : { ...node, position: defaultPosition(editablePlan, i, parallel) }
    )));
  }, [parallel, setNodes]);

  // 상태/선택 변경 시 data만 갱신 (위치 유지)
  useEffect(() => {
    setNodes(prev =>
      prev.map((node, i) => ({
        ...node,
        data: buildNodeData(editablePlan[i] ?? editablePlan[0], i),
      }))
    );
  }, [workflowState, activeStep, selectedNode, buildNodeData, setNodes, editablePlan]);

  // 엣지 갱신 — 기본 smoothstep, 진행 중이면 강조
  useEffect(() => {
    setEdges(
      buildEdgePairs(editablePlan, parallel).map(([from, to]) => {
        const sourceRun = stepRuns?.[from]?.status?.toLowerCase();
        const isActive = workflowState === 'running' && (
          parallel ? sourceRun === 'success' || sourceRun === 'running' : from <= activeStep
        );
        return {
          id: `edge-${from}-${to}`,
          source: `node-${from}`,
          target: `node-${to}`,
          type: 'smoothstep' as const,
          animated: isActive,
          style: { stroke: isActive ? CANVAS_COLORS.edgeActive : CANVAS_COLORS.edgeIdle, strokeWidth: 1.5 },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 14,
            height: 14,
            color: isActive ? CANVAS_COLORS.edgeActive : CANVAS_COLORS.edgeIdle,
          },
        };
      })
    );
  }, [editablePlan, workflowState, activeStep, setEdges, CANVAS_COLORS, parallel, stepRuns]);

  const handleNodeClick: NodeMouseHandler<WorkflowNodeType> = useCallback(
    (_, node) => {
      onSelectNode(node.data.nodeIdx);
    },
    [onSelectNode]
  );

  /* ── 항목 3: 빈 상태 — editablePlan이 없을 때 도트 그리드 위에 오버레이 ── */
  const isEmpty = editablePlan.length === 0;

  /* 로딩 신호: plan_thinking / mcp_plan_thinking 상태면 스켈레톤 3개 */
  const isLoading = workflowState === 'plan_thinking' || workflowState === 'mcp_plan_thinking';

  return (
    <div className="relative w-full h-full">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={handleNodeClick}
        onNodeDragStop={handleNodeDragStop}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 0.95, minZoom: 0.4 }}
        minZoom={0.3}
        maxZoom={2}
        nodesDraggable
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} color={CANVAS_COLORS.dot} />
        {/* MiniMap — 테마 인지 카드 */}
        <MiniMap
          style={miniMapStyle}
          nodeColor={miniMapNodeColor}
          nodeStrokeWidth={0}
          nodeBorderRadius={3}
          maskColor={CANVAS_COLORS.miniMapMask}
          pannable
          zoomable
        />
        <Controls showInteractive={false} className="!shadow-flat !rounded-[6px] !border !border-f-border !bg-f-surface [&>button]:!bg-transparent [&>button]:!border-0 [&>button]:!text-f-t3 hover:[&>button]:!text-f-t1" />
      </ReactFlow>

      {/* 로딩 오버레이 — 스켈레톤 노드 3개 */}
      {isEmpty && isLoading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="flex items-center gap-[124px]">
            {[0, 1, 2].map(i => (
              <div
                key={i}
                className="relative w-[256px] rounded-[10px] border border-f-border bg-f-surface shadow-flat animate-pulse overflow-hidden"
                style={{ animationDelay: `${i * 0.15}s` }}
              >
                <div className="absolute left-0 top-2 bottom-2 w-[3.5px] rounded-r-[3px] bg-f-border" aria-hidden />
                <div className="pl-3.5 pr-2.5 pt-2.5 pb-2.5">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="h-2.5 flex-1 rounded bg-f-surface2" />
                    <div className="w-14 h-[20px] rounded-full bg-f-surface2 shrink-0" />
                  </div>
                  <div className="h-2 w-32 rounded bg-f-surface2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 빈 상태 오버레이 — 도트 그리드 위에 중앙 카드 */}
      {isEmpty && !isLoading && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="flex flex-col items-center gap-4">
            <div className="w-12 h-12 rounded-[10px] bg-f-surface border border-f-border shadow-flat flex items-center justify-center">
              <GitBranch size={20} strokeWidth={1.4} className="text-f-t3" aria-hidden />
            </div>
            <div className="text-center max-w-[260px]">
              <p className="text-[13px] font-semibold text-f-t2 mb-1 tracking-[-0.005em]">분석 계획이 없습니다</p>
              <p className="text-[11.5px] text-f-t4 leading-snug">케이스를 선택하거나 우측 패널에서 새 분석을 시작하세요</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
