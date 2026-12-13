export type NodeType = '决定' | '实验' | '发布' | '发现';
export type Granularity = '里程碑' | '事项' | '细节';
export type NodeStatus = '进行中' | '完成' | '放弃';
export type DecisionStatus = '待定' | '已定' | '已被取代';
export type SuggestionStatus = '待表态' | '已采纳' | '默认采用' | '搁置' | '已拒绝';
export type StepStatus = '能走通' | '断了' | '半成品' | '未验证';
export type SceneMap = 'off' | 'text';

export interface ThreadNode {
  schemaVersion: number;
  id: number;
  title: string;
  type: NodeType;
  granularity: Granularity;
  status: NodeStatus;
  restartCondition?: string;
  parentId?: number;
  lane?: 'main' | 'branch';
  mergedFrom?: number[];
  featureIds?: string[];
  time: string;
  provenance: {
    files: string[];
    gitSha?: string;
    sessionExcerpt?: { text: string; aiParaphrased: true };
  };
  links: {
    decisions?: string[];
    suggestions?: string[];
    flows?: string[];
  };
}

export interface Decision {
  schemaVersion: number;
  id: string;
  nodeId: number;
  want: string;
  chose: string;
  rejected: string;
  restartCondition: string;
  status: DecisionStatus;
  supersededBy?: string;
}

export interface Suggestion {
  schemaVersion: number;
  id: string;
  nodeId: number;
  claim: string;
  status: SuggestionStatus;
  rejectionReason?: string;
  fourQuestions?: {
    relevance?: string;
    maintenanceCost?: string;
    smallerTest?: string;
    previouslyRejected?: string;
  };
}

export interface FlowStep {
  id: number;
  text: string;
  status: StepStatus;
  asOfNode: number;
  stale?: boolean;
  evidence?: {
    command: string;
    expect: string;
    files: string[];
    at: string;
    result: 'pass' | 'fail';
    hash: string;
  };
}

export interface Flow {
  schemaVersion: number;
  id: string;
  name: string;
  featureId?: string;
  steps: FlowStep[];
}

export interface Feature {
  schemaVersion: number;
  id: string;
  name: string;
  parentId?: string;
  sinceNode: number;
  note?: string;
}

export interface ThreadConfig {
  schemaVersion: number;
  sceneMap: SceneMap;
  focusNode?: number | null;
  pitch?: string;
}

export interface ProjectSummary {
  root: string;
  name: string;
  exists: boolean;
  nodeCount: number;
  focusTitle: string;
  failed: boolean;
  updatedAt: string | null;
}

export interface ProjectsResponse {
  defaultRoot: string;
  registryFile: string;
  projects: ProjectSummary[];
}

// AI 画的图：一张图一个 SVG 文件，存在 .thread/figures/ 下。
// name 取自文件名（去掉 .svg），svg 是文件原文，由查看器直接渲染。
export interface Figure {
  name: string;
  svg: string;
}

export interface Ledger {
  config: ThreadConfig | null;
  nodes: ThreadNode[];
  decisions: Decision[];
  suggestions: Suggestion[];
  flows: Flow[];
  features: Feature[];
  figures: Figure[];
  brief: string;
  loadErrors: { file: string; message: string }[];
}
