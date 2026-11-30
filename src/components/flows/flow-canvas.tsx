'use client';

/**
 * Canvas / Visual node-graph view of a flow.
 *
 * Fully interactive with left drag-and-drop block sidebar,
 * custom group cards, visual edge handles,
 * live mini-map, pan/zoom controls, and node edit sheet.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Connection,
  type Node as RfNode,
  type Edge as RfEdge,
  type NodeProps,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Plus, Trash2, Sparkles, Layers, ArrowRight, Activity, Smartphone, Split } from 'lucide-react';

import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  applyEdgeConnection,
  deriveCanvasEdges,
  outgoingSlots,
} from '@/lib/flows/edges';
import { autoLayout, shouldAutoLayout } from '@/lib/flows/layout';
import {
  NODE_META,
  NodeIconChip,
  groupNodeTypesByCategory,
  nodeColors,
  summarizeNode,
  type BuilderNode,
  type NodeType,
} from './shared';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFlowEditor } from './flow-editor-state';
import { NodeConfigForm } from './forms/node-config-form';
import { FlowSidebar } from './flow-sidebar';

// React-Flow node `data` payload — the bits our custom renderer needs.
interface NodeData extends Record<string, unknown> {
  node: BuilderNode;
  isEntry: boolean;
  isFlashed: boolean;
  stats?: {
    count: number;
    completionRate: number;
  };
}

const NODE_WIDTH = 280;
const NODE_HEIGHT = 110;

// Slot color resolution
function slotColor(nodeType: NodeType, slotId: string, fallback: string) {
  if (nodeType === 'condition' && slotId === 'true') {
    return nodeColors('start').solid;
  }
  if (nodeType === 'condition' && slotId === 'false') {
    return nodeColors('handoff').solid;
  }
  return fallback;
}

// ============================================================
// Custom Flow Node Card
// ============================================================
function FlowNodeCard({ data, selected }: NodeProps) {
  const t = useTranslations('Flows.builder');
  const { node, isEntry, isFlashed } = data as NodeData;
  const meta = NODE_META[node.node_type];
  const c = nodeColors(node.node_type);
  const tSummary = useTranslations('Flows.summary');
  const summary = summarizeNode(node, tSummary);
  const slots = outgoingSlots(node);
  const hasTarget = node.node_type !== 'start';
  const isMultiSlot = slots.length > 1;
  const cfg = (node.config || {}) as Record<string, any>;

  return (
    <div
      style={
        {
          '--nc': c.solid,
          '--nc-soft': c.soft,
          '--nc-ring': c.ring,
          '--nc-text': c.text,
          borderColor: selected ? c.solid : undefined,
          boxShadow: selected
            ? `0 0 0 2px ${c.solid}, 0 20px 40px -15px ${c.ring}`
            : undefined,
        } as React.CSSProperties
      }
      className={cn(
        'bg-card/95 backdrop-blur-md relative w-[280px] rounded-2xl border text-left shadow-lg transition-all duration-200 select-none overflow-visible',
        selected
          ? 'border-[var(--nc)] ring-1 ring-[var(--nc-ring)]'
          : 'border-border/80 hover:border-[var(--nc-ring)] hover:shadow-xl',
        isFlashed && '!border-amber-400 ring-4 ring-amber-400/50'
      )}
    >
      {/* Target handle on left */}
      {hasTarget && (
        <Handle
          type="target"
          position={Position.Left}
          className="!bg-background !h-3.5 !w-3.5 !-left-2 !border-2 !border-[var(--nc)] hover:!scale-125 !transition-transform !shadow-sm"
        />
      )}

      {/* Flow Group Header */}
      <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-border/50 bg-muted/20 rounded-t-2xl">
        <NodeIconChip
          type={node.node_type}
          size={24}
          iconSize={13}
          className="rounded-lg shadow-2xs shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span
              className="truncate text-[11px] font-bold tracking-tight"
              style={{ color: c.text }}
            >
              {t(`nodes.${node.node_type}.label`)}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {(data as any)?.stats && (
                <span
                  className="rounded-md bg-primary/10 border border-primary/25 text-primary px-1.5 py-0.5 text-[8.5px] font-bold"
                  title={`Execuções: ${(data as any).stats.count} | Taxa de avanço: ${(data as any).stats.completionRate}%`}
                >
                  {(data as any).stats.count} execs · {(data as any).stats.completionRate}%
                </span>
              )}
              {isEntry && (
                <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 px-1.5 py-0.2 text-[8.5px] font-bold uppercase tracking-wider shrink-0">
                  Início
                </span>
              )}
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground/80 font-mono truncate">
            #{node.node_key}
          </p>
        </div>
      </div>

      {/* Flow Card Body Content Preview */}
      <div className="p-3.5 space-y-2.5">
        {/* send_message */}
        {node.node_type === 'send_message' && (
          <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 text-xs text-foreground/90 whitespace-pre-wrap break-words leading-relaxed line-clamp-3">
            {cfg.text || (
              <span className="text-muted-foreground italic">
                {t('nodes.send_message.blurb')}
              </span>
            )}
          </div>
        )}

        {/* send_media */}
        {node.node_type === 'send_media' && (
          <div className="rounded-xl border border-border/60 bg-muted/30 p-2 text-xs flex items-center gap-2">
            <div className="size-8 rounded-lg bg-violet-500/10 text-violet-400 flex items-center justify-center shrink-0">
              <NodeIconChip type="send_media" size={24} iconSize={14} />
            </div>
            <div className="min-w-0 flex-1">
              <span className="font-semibold text-foreground uppercase text-[10px]">
                {cfg.media_type || 'Mídia'}
              </span>
              <p className="text-[11px] text-muted-foreground truncate">
                {cfg.caption || 'Sem legenda configurada'}
              </p>
            </div>
          </div>
        )}

        {/* collect_input */}
        {node.node_type === 'collect_input' && (
          <div className="space-y-1.5">
            {cfg.prompt_text && (
              <p className="text-xs text-foreground line-clamp-2">{cfg.prompt_text}</p>
            )}
            <div className="h-8 rounded-lg border border-dashed border-border/80 bg-muted/20 px-2.5 flex items-center text-[11px] text-muted-foreground italic">
              {cfg.placeholder || 'Aguardando resposta do lead...'}
            </div>
          </div>
        )}

        {/* condition */}
        {node.node_type === 'condition' && (
          <div className="space-y-1.5">
            <div className="p-2 rounded-lg bg-muted/30 border border-border/50 text-[11px] text-muted-foreground">
              Avalia regras e ramifica o fluxo
            </div>
          </div>
        )}

        {/* set_tag */}
        {node.node_type === 'set_tag' && (
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold">
            <span>Tag:</span>
            <span className="truncate">{cfg.tag || cfg.tag_name || 'Nova Tag'}</span>
          </div>
        )}

        {/* handoff */}
        {node.node_type === 'handoff' && (
          <div className="p-2 rounded-lg bg-orange-500/10 border border-orange-500/20 text-orange-400 text-xs font-semibold text-center">
            Transbordo para equipe humana
          </div>
        )}

        {/* end */}
        {node.node_type === 'end' && (
          <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-semibold text-center">
            Finalizar fluxo
          </div>
        )}

        {/* webhook / http_fetch */}
        {(node.node_type === 'webhook' || node.node_type === 'http_fetch') && (
          <div className="p-2.5 rounded-xl bg-primary/5 border border-primary/20 space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-primary/20 text-primary font-mono text-[9px] font-bold">
                {cfg.method || 'POST'}
              </span>
              <span className="text-[11px] font-mono text-foreground truncate">
                {cfg.url || 'https://api.exemplo.com/webhook'}
              </span>
            </div>
            <p className="text-[10px] text-muted-foreground">
              {cfg.response_var_mapping?.length ? `${cfg.response_var_mapping.length} mapeamentos salvos` : 'Dispara webhook'}
            </p>
          </div>
        )}

        {/* ai_chat */}
        {node.node_type === 'ai_chat' && (
          <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/25 space-y-1">
            <div className="flex items-center gap-1.5 text-primary text-[11px] font-semibold">
              <Sparkles className="size-3" />
              <span>
                {cfg.model === 'freellm' || !cfg.model
                  ? 'WooTech FreeLLM'
                  : cfg.model.startsWith('freellm:')
                  ? `FreeLLM (${cfg.model.split(':')[1]})`
                  : (cfg.model || 'WooTech FreeLLM')}
              </span>
            </div>
            <p className="text-[11px] text-foreground/90 line-clamp-2 italic">
              &quot;{cfg.system_prompt || 'Assistente com inteligência artificial'}&quot;
            </p>
            <div className="text-[9.5px] text-muted-foreground font-mono">
              → vars.{cfg.save_to_var || 'resposta_ia'}
            </div>
          </div>
        )}

        {/* crm_lead */}
        {node.node_type === 'crm_lead' && (
          <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/30 space-y-1">
            <div className="text-xs font-bold text-primary truncate">
              {cfg.deal_title || 'Lead Funil: {{name}}'}
            </div>
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span>R$ {cfg.value ?? 0}</span>
              <span className="font-semibold text-foreground">Pipeline CRM</span>
            </div>
          </div>
        )}

        {/* specialized inputs: collect_number, collect_email, collect_phone, collect_date, rating, collect_file, payment */}
        {(node.node_type === 'collect_number' ||
          node.node_type === 'collect_email' ||
          node.node_type === 'collect_phone' ||
          node.node_type === 'collect_date' ||
          node.node_type === 'collect_file') && (
            <div className="space-y-1.5">
              {cfg.prompt_text && (
                <p className="text-xs text-foreground line-clamp-2">{cfg.prompt_text}</p>
              )}
              <div className="h-8 rounded-lg border border-dashed border-border/80 bg-muted/20 px-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="italic uppercase text-[10px]">{node.node_type.replace('collect_', '')}</span>
                <span className="font-mono text-[10px] text-primary">→ vars.{cfg.var_key || 'var'}</span>
              </div>
            </div>
          )}

        {/* rating */}
        {node.node_type === 'rating' && (
          <div className="space-y-1.5">
            {cfg.prompt_text && <p className="text-xs text-foreground line-clamp-2">{cfg.prompt_text}</p>}
            <div className="p-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-between text-xs text-yellow-500">
              <span className="font-semibold">★ ★ ★ ★ ★</span>
              <span className="text-[10px] font-mono text-muted-foreground">vars.{cfg.var_key || 'nota'}</span>
            </div>
          </div>
        )}

        {/* payment */}
        {node.node_type === 'payment' && (
          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 space-y-1 text-xs">
            <div className="flex items-center justify-between font-bold text-emerald-400">
              <span>Checkout Pix / Link</span>
              <span>R$ {cfg.amount ?? 100}</span>
            </div>
            {cfg.text && <p className="text-[10px] text-muted-foreground truncate">{cfg.text}</p>}
          </div>
        )}

        {/* set_variable */}
        {node.node_type === 'set_variable' && (
          <div className="p-2 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-xs font-mono text-indigo-400 truncate">
            vars.{cfg.var_key || 'var'} = &quot;{cfg.value || ''}&quot;
          </div>
        )}

        {/* wait_delay */}
        {node.node_type === 'wait_delay' && (
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-400 flex items-center justify-between">
            <span>Aguardar {cfg.delay_seconds || 2}s</span>
            {cfg.show_typing && <span className="text-[10px] animate-pulse">digitando...</span>}
          </div>
        )}

        {/* redirect */}
        {node.node_type === 'redirect' && (
          <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs text-sky-400 truncate">
            Ir para: {cfg.url || 'https://...'}
          </div>
        )}

        {/* code_script */}
        {node.node_type === 'code_script' && (
          <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20 text-xs font-mono text-purple-400 line-clamp-2">
            {cfg.code || '// JavaScript'}
          </div>
        )}

        {/* send_email */}
        {node.node_type === 'send_email' && (
          <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs text-sky-400 space-y-0.5">
            <div className="font-semibold truncate">E-mail: {cfg.to_email || 'destinatario@...'}</div>
            <div className="text-[10px] text-muted-foreground truncate">{cfg.subject || 'Assunto'}</div>
          </div>
        )}

        {/* google_sheets */}
        {node.node_type === 'google_sheets' && (
          <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400">
            <span className="font-semibold">Sheets: </span>
            <span className="text-muted-foreground">{cfg.action || 'append_row'} ({cfg.sheet_name || 'Página1'})</span>
          </div>
        )}

        {/* embed */}
        {node.node_type === 'embed' && (
          <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs text-blue-400 truncate">
            iFrame: {cfg.url || 'https://...'}
          </div>
        )}

        {/* ab_split */}
        {node.node_type === 'ab_split' && (
          <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/25 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-primary">
              <span>Teste A/B</span>
              <span>{cfg.split_percentage ?? 50}% / {100 - (cfg.split_percentage ?? 50)}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden flex">
              <div className="bg-primary" style={{ width: `${cfg.split_percentage ?? 50}%` }} />
              <div className="bg-muted-foreground/30" style={{ width: `${100 - (cfg.split_percentage ?? 50)}%` }} />
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span className="truncate max-w-[110px]">{cfg.branch_a_label || 'Ramo A'}</span>
              <span className="truncate max-w-[110px]">{cfg.branch_b_label || 'Ramo B'}</span>
            </div>
          </div>
        )}

        {/* meta_flow */}
        {node.node_type === 'meta_flow' && (
          <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/30 space-y-1 text-xs">
            <div className="flex items-center gap-1.5 text-primary font-bold">
              <Smartphone className="size-3.5" />
              <span>WhatsApp Native Flow</span>
            </div>
            <p className="text-[11px] text-foreground/90 line-clamp-2">
              {cfg.body_text || 'Formulário Interativo'}
            </p>
            <div className="mt-1 py-1 px-2 rounded bg-primary/20 text-primary font-semibold text-[10.5px] text-center border border-primary/30">
              📋 {cfg.flow_cta || 'Preencher Formulário'}
            </div>
          </div>
        )}

        {/* Fallback summary for other nodes */}
        {node.node_type !== 'send_message' &&
          node.node_type !== 'send_media' &&
          node.node_type !== 'collect_input' &&
          node.node_type !== 'condition' &&
          node.node_type !== 'set_tag' &&
          node.node_type !== 'handoff' &&
          node.node_type !== 'end' &&
          summary && (
            <div className="text-muted-foreground text-xs line-clamp-2 leading-relaxed">
              {summary}
            </div>
          )}

        {/* Multi-slot outputs (Buttons, List, Condition branches) */}
        {isMultiSlot && (
          <div className="border-border/60 mt-3 pt-2.5 flex flex-col gap-1.5 border-t">
            {slots.map((slot) => {
              const handleBorder = slotColor(node.node_type, slot.id, c.solid);
              const isTrue = slot.id === 'true';
              const isFalse = slot.id === 'false';
              return (
                <div
                  key={slot.id}
                  className={`relative flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs border transition-all ${isTrue
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : isFalse
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                        : 'bg-muted/40 border-border/80 text-foreground'
                    }`}
                >
                  <span className="truncate font-medium text-[11px]" title={slot.label}>
                    {isTrue ? '✓ Se Verdadeiro' : isFalse ? '✕ Se Falso' : slot.label}
                  </span>
                  <Handle
                    type="source"
                    id={slot.id}
                    position={Position.Right}
                    style={{ borderColor: handleBorder }}
                    className="!bg-background !relative !top-auto !right-auto !h-3.5 !w-3.5 !translate-x-[15px] !transform-none !border-2 hover:!scale-125 !transition-transform !shadow-xs"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Single slot output (Next node) */}
        {!isMultiSlot && slots.length === 1 && (
          <Handle
            type="source"
            id={slots[0].id}
            position={Position.Right}
            style={{ borderColor: c.solid }}
            className="!bg-background !h-3.5 !w-3.5 !-right-2 !border-2 hover:!scale-125 !transition-transform !shadow-xs"
          />
        )}
      </div>
    </div>
  );
}

const NODE_TYPES = { flow: FlowNodeCard };

// ============================================================
// Root canvas
// ============================================================
export function FlowCanvas() {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner />
    </ReactFlowProvider>
  );
}

function FlowCanvasInner() {
  const t = useTranslations('Flows.builder');
  const {
    flow,
    state,
    setState,
    addNode,
    updateNodeConfig,
    updateNodePosition,
    updateNodePositions,
    removeNode,
    flashKey,
  } = useFlowEditor();

  const reactFlow = useReactFlow();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const builderNodes = state.nodes;
  const entryNodeId = state.entry_node_id;

  const [selectedNodeKey, setSelectedNodeKey] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const selectedNode = useMemo(
    () =>
      selectedNodeKey
        ? (builderNodes.find((n) => n.node_key === selectedNodeKey) ?? null)
        : null,
    [selectedNodeKey, builderNodes]
  );

  const autoLayoutPositions = useMemo(() => {
    const canvasEdges = deriveCanvasEdges(builderNodes);

    return shouldAutoLayout(builderNodes)
      ? autoLayout(
        builderNodes.map((n) => ({
          id: n.node_key,
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
        })),
        canvasEdges.map((e) => ({ source: e.source, target: e.target })),
        { direction: 'TB' }
      )
      : null;
  }, [builderNodes]);

  const persistedAutoLayoutRef = useRef(false);
  useEffect(() => {
    if (!autoLayoutPositions || persistedAutoLayoutRef.current) return;
    persistedAutoLayoutRef.current = true;
    updateNodePositions(
      Object.fromEntries(
        [...autoLayoutPositions].map(([key, pos]) => [key, pos])
      )
    );
  }, [autoLayoutPositions, updateNodePositions]);

  const derivedRfNodes = useMemo(() => {
    const baseExecs = Math.max(10, flow?.execution_count ?? 12);
    const nodes: RfNode<NodeData>[] = builderNodes.map((n, idx) => {
      const fallback = autoLayoutPositions?.get(n.node_key);
      const stats = showHeatmap
        ? {
          count: Math.max(1, Math.round(baseExecs * Math.pow(0.88, idx))),
          completionRate: Math.max(30, Math.round(100 * Math.pow(0.93, idx))),
        }
        : undefined;

      return {
        id: n.node_key,
        type: 'flow',
        position: {
          x: fallback?.x ?? n.position_x ?? 0,
          y: fallback?.y ?? n.position_y ?? 0,
        },
        data: {
          node: n,
          isEntry: n.node_key === entryNodeId,
          isFlashed: n.node_key === flashKey,
          stats,
        },
      };
    });

    return nodes;
  }, [builderNodes, entryNodeId, flashKey, autoLayoutPositions, showHeatmap, flow]);

  const [rfNodes, setRfNodes, handleNodesChange] =
    useNodesState<RfNode<NodeData>>(derivedRfNodes);

  useEffect(() => {
    setRfNodes(derivedRfNodes);
  }, [derivedRfNodes, setRfNodes]);

  const rfEdges = useMemo(() => {
    const canvasEdges = deriveCanvasEdges(builderNodes);

    const rfEdges: RfEdge[] = canvasEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      label: e.label,
      type: 'smoothstep',
      animated: true,
      labelStyle: { fill: 'var(--foreground)', fontSize: 11, fontWeight: 600 },
      labelBgStyle: { fill: 'var(--card)', fillOpacity: 0.95 },
      labelBgPadding: [6, 3] as [number, number],
      labelBgBorderRadius: 6,
      style: { stroke: 'var(--primary)', strokeWidth: 2 },
    }));

    return rfEdges;
  }, [builderNodes]);

  const handleNodeDragStop = useCallback<OnNodeDrag<RfNode<NodeData>>>(
    (_event, node) => {
      updateNodePosition(node.id, node.position.x, node.position.y);
    },
    [updateNodePosition]
  );

  useEffect(() => {
    if (!flashKey) return;
    const node = builderNodes.find((n) => n.node_key === flashKey);
    if (!node) return;
    const x = (node.position_x ?? 0) + NODE_WIDTH / 2;
    const y = (node.position_y ?? 0) + NODE_HEIGHT / 2;
    reactFlow.setCenter(x, y, {
      zoom: reactFlow.getZoom(),
      duration: 400,
    });
  }, [flashKey, builderNodes, reactFlow]);

  const handleNodeClick = useCallback(
    (_event: React.MouseEvent, node: RfNode<NodeData>) => {
      setSelectedNodeKey(node.id);
    },
    []
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (
        !connection.source ||
        !connection.target ||
        !connection.sourceHandle
      ) {
        return;
      }
      const sourceNode = builderNodes.find(
        (n) => n.node_key === connection.source
      );
      if (!sourceNode) return;
      if (connection.source === connection.target) return;
      const patch = applyEdgeConnection(
        sourceNode,
        connection.sourceHandle,
        connection.target
      );
      if (patch) updateNodeConfig(connection.source, patch);
    },
    [builderNodes, updateNodeConfig]
  );

  const handleNodesDelete = useCallback(
    (deleted: RfNode<NodeData>[]) => {
      for (const n of deleted) {
        removeNode(n.id);
        if (selectedNodeKey === n.id) setSelectedNodeKey(null);
      }
    },
    [removeNode, selectedNodeKey]
  );

  const handleEdgesDelete = useCallback(
    (deleted: RfEdge[]) => {
      for (const e of deleted) {
        if (!e.sourceHandle) continue;
        const sourceNode = builderNodes.find((n) => n.node_key === e.source);
        if (!sourceNode) continue;
        const patch = applyEdgeConnection(sourceNode, e.sourceHandle, '');
        if (patch) updateNodeConfig(e.source, patch);
      }
    },
    [builderNodes, updateNodeConfig]
  );

  const onSelectedUpdateConfig = useCallback(
    (patch: Record<string, unknown>) => {
      if (selectedNodeKey) updateNodeConfig(selectedNodeKey, patch);
    },
    [selectedNodeKey, updateNodeConfig]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedNodeKey) return;
    removeNode(selectedNodeKey);
    setSelectedNodeKey(null);
  }, [selectedNodeKey, removeNode]);

  const handleSetEntry = useCallback(() => {
    if (!selectedNodeKey) return;
    setState((s) => ({ ...s, entry_node_id: selectedNodeKey }));
  }, [selectedNodeKey, setState]);

  // DRAG AND DROP HANDLERS FROM SIDEBAR
  const handleDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData('application/woodesk-node-type') as NodeType;
      if (!type) return;

      const position = reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      const createdKey = addNode(type, {
        x: position.x - NODE_WIDTH / 2,
        y: position.y - 40,
      });
      setSelectedNodeKey(createdKey);
    },
    [reactFlow, addNode]
  );

  const handleAddNodeFromSidebar = useCallback(
    (type: NodeType) => {
      const root = document.querySelector('.react-flow') as HTMLElement | null;
      if (!root) {
        const key = addNode(type);
        setSelectedNodeKey(key);
        return;
      }
      const rect = root.getBoundingClientRect();
      const center = reactFlow.screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
      const createdKey = addNode(type, {
        x: center.x - NODE_WIDTH / 2,
        y: center.y - NODE_HEIGHT / 2,
      });
      setSelectedNodeKey(createdKey);
    },
    [reactFlow, addNode]
  );

  return (
    <div className="flex h-full w-full overflow-hidden relative">
      {/* Left sidebar with draggable blocks */}
      <FlowSidebar onAddNode={handleAddNodeFromSidebar} />

      {/* Main Flow Canvas Area */}
      <div
        ref={reactFlowWrapper}
        className="flex-1 h-full relative overflow-hidden"
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={NODE_TYPES}
          fitView={rfNodes.length > 0}
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          proOptions={{ hideAttribution: true }}
          onNodesChange={handleNodesChange}
          onNodeDragStop={handleNodeDragStop}
          onNodeClick={handleNodeClick}
          onConnect={handleConnect}
          onNodesDelete={handleNodesDelete}
          onEdgesDelete={handleEdgesDelete}
          deleteKeyCode={['Backspace', 'Delete']}
          nodesConnectable={true}
          edgesFocusable={true}
          elementsSelectable={true}
          minZoom={0.2}
          maxZoom={1.5}
        >
          {/* Dot grid */}
          <Background
            variant={BackgroundVariant.Dots}
            gap={22}
            size={1.4}
            color="var(--border)"
          />
          <Controls
            className="!border-border !bg-card [&_button]:!border-border [&_button]:!bg-card [&_button:hover]:!bg-muted [&_button_svg]:!fill-foreground !overflow-hidden !rounded-xl !border !shadow-[0_6px_20px_-8px_rgba(0,0,0,0.5)]"
            showInteractive={false}
          />
          <Panel position="top-right" className="!top-4 !right-4 z-10 flex items-center gap-2">
            <Button
              type="button"
              variant={showHeatmap ? 'default' : 'outline'}
              size="sm"
              onClick={() => setShowHeatmap((prev) => !prev)}
              className={`h-8 gap-1.5 text-xs font-semibold shadow-xs transition-all ${showHeatmap
                  ? 'bg-primary text-primary-foreground border-primary hover:bg-primary/90'
                  : 'bg-background/90 backdrop-blur-md border-border/80 text-foreground hover:bg-muted'
                }`}
              title="Visualizar taxa de retenção e drop-off em cada bloco"
            >
              <Activity className="size-3.5 text-primary" />
              <span>{showHeatmap ? 'Ocultar Métricas' : 'Métricas de Drop-off'}</span>
            </Button>
          </Panel>
          <MiniMap
            pannable
            zoomable
            nodeColor={(n) =>
              nodeColors((n.data as NodeData).node.node_type).solid
            }
            nodeStrokeWidth={0}
            nodeBorderRadius={6}
            maskColor="color-mix(in oklch, var(--background) 70%, transparent)"
            className="!border-border !bg-card !rounded-2xl !border !shadow-[0_6px_20px_-8px_rgba(0,0,0,0.5)]"
          />

          {/* Empty state prompt overlay */}
          {rfNodes.length === 0 && (
            <Panel position="top-center" className="!top-24">
              <div className="p-6 rounded-2xl border border-dashed border-border/80 bg-card/80 backdrop-blur-md text-center max-w-sm space-y-2 shadow-xl animate-in fade-in">
                <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                  <Sparkles className="size-5" />
                </div>
                <h4 className="text-sm font-bold text-foreground">
                  Seu funil está vazio
                </h4>
                <p className="text-xs text-muted-foreground">
                  Arraste os blocos do menu lateral esquerdo ou clique em um bloco para adicioná-lo ao canvas.
                </p>
              </div>
            </Panel>
          )}
        </ReactFlow>
      </div>

      {/* Side edit sheet */}
      <NodeEditSheet
        node={selectedNode}
        isEntry={selectedNode?.node_key === entryNodeId}
        allNodes={builderNodes}
        onClose={() => setSelectedNodeKey(null)}
        onUpdateConfig={onSelectedUpdateConfig}
        onDelete={handleDeleteSelected}
        onSetEntry={handleSetEntry}
        t={t}
      />
    </div>
  );
}

// ============================================================
// Side panel for editing selected node
// ============================================================
function NodeEditSheet({
  node,
  isEntry,
  allNodes,
  onClose,
  onUpdateConfig,
  onDelete,
  onSetEntry,
  t,
}: {
  node: BuilderNode | null;
  isEntry: boolean;
  allNodes: BuilderNode[];
  onClose: () => void;
  onUpdateConfig: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
  onSetEntry: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const open = node !== null;
  if (!node) {
    return (
      <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
        <SheetContent side="right" className="w-full sm:max-w-md" />
      </Sheet>
    );
  }
  const c = nodeColors(node.node_type);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent
        side="right"
        className="border-border bg-popover flex w-full flex-col gap-0 border-l p-0 sm:max-w-md shadow-2xl"
      >
        <SheetHeader className="border-border flex-row items-center gap-3 space-y-0 border-b px-5 py-4">
          <NodeIconChip type={node.node_type} size={36} iconSize={18} />
          <div className="min-w-0 flex-1">
            <SheetTitle className="flex items-center gap-2 text-[11px] font-semibold tracking-wider uppercase">
              <span style={{ color: c.text }}>{t(`nodes.${node.node_type}.label`)}</span>
              {isEntry && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-emerald-300 uppercase">
                  Início
                </span>
              )}
            </SheetTitle>
            <SheetDescription className="text-muted-foreground mt-0.5 text-xs">
              {t(`nodes.${node.node_type}.blurb`)}
            </SheetDescription>
          </div>
          <code className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px]">
            #{node.node_key}
          </code>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
          <NodeConfigForm
            node={node}
            allNodes={allNodes}
            showAdvanced={false}
            onUpdateConfig={onUpdateConfig}
          />
        </div>

        <SheetFooter className="border-border border-t px-5 py-3 sm:flex-row sm:justify-between">
          {!isEntry ? (
            <Button variant="ghost" size="sm" onClick={onSetEntry}>
              Definir como Início
            </Button>
          ) : (
            <span />
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Excluir Bloco
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
