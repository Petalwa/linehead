import dagre from 'dagre';
import type { FlowStep } from '../types';

export interface StepBox {
  step: FlowStep;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function layoutFlow(steps: FlowStep[]): {
  boxes: StepBox[];
  width: number;
  height: number;
} {
  const boxWidth = 196;
  const boxHeight = 96;
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: 'LR', ranksep: 64, nodesep: 28, marginx: 12, marginy: 12 });
  graph.setDefaultEdgeLabel(() => ({}));

  steps.forEach((step) => {
    graph.setNode(`s${step.id}`, { width: boxWidth, height: boxHeight });
  });
  for (let index = 0; index < steps.length - 1; index += 1) {
    graph.setEdge(`s${steps[index].id}`, `s${steps[index + 1].id}`);
  }

  dagre.layout(graph);

  const boxes = steps.map((step) => {
    const point = graph.node(`s${step.id}`);
    return {
      step,
      x: point.x - boxWidth / 2,
      y: point.y - boxHeight / 2,
      width: boxWidth,
      height: boxHeight,
    };
  });

  const size = graph.graph() as { width?: number; height?: number };
  return {
    boxes,
    width: Math.ceil(size.width ?? 640),
    height: Math.ceil(size.height ?? 140),
  };
}
