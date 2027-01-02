/**
 * 分区外壳：声明驱动的多布局外壳实现。
 *
 * 平台要支持的 13 种外壳级布局全部由这里提供，每种只是一份「区域集合 + grid」声明，
 * 槽位落区与呈现形态按区域集合推导，几何按断点从同一份声明收敛。
 */

export {
  algorithmOfLayout,
  partitionLayoutOf,
  type PartitionLayout,
  type PartitionRegionSpec,
} from './declaration.ts';
export {
  bindingsFor,
  declarationFor,
  featuresFor,
} from './binding-rules.ts';
export {
  containerPositionOf,
  containerPositionsOf,
  partitionGeometry,
  regionCssClass,
  regionTrackBudget,
  resolvePartitionGrid,
  resolvePartitionRegions,
  gridAt,
  type PartitionGeometry,
  type ResolvedPartitionGrid,
} from './geometry.ts';
export {
  createPartitionModel,
  shellDeclarationOf,
  type PartitionCell,
  type PartitionShellModel,
  type PartitionSlotEntry,
} from './assembly.ts';
export {
  createPartitionShellBinding,
  createPartitionShellModelBinding,
  type PartitionReactApi,
  type PartitionShellProps,
  type PartitionShellModelProps,
  type PartitionSlotContext,
} from './bindings/react.ts';
export {
  attachDrawerA11y,
  type DrawerA11yHandle,
  type DrawerA11yOptions,
} from './bindings/drawer-a11y.ts';

export {
  budgetSharingOf,
  choiceContextFor,
  evaluateSlots,
  finalizeEvaluations,
  placementAt,
  placementFacts,
  presentedOf,
  resolveChoice,
  scopedLayoutFor,
  type BudgetSharingFact,
  type ShellChoiceContext,
  type SlotEvaluation,
  type SlotEvaluationDraft,
  type SlotFeasibility,
  type SlotOutcome,
  type ShellPlacementSource,
  type SpaceCertainty,
} from './evaluation.ts';
export {
  diagnoseRun,
  alternativesOf,
  probeRun,
  assertNoDrift,
  diagnoseShell,
  evaluationOf,
  staticChecks,
  type ShellAssetDiagnosis,
  type ShellDiagnosisCode,
  type ShellDiagnosisOptions,
  type ShellDiagnosisOwner,
  type ShellDiagnosisSeverity,
  type ShellForcedVerdict,
  type ShellRunDiagnosis,
} from './diagnosis.ts';
export {
  SHELL_BREAKPOINT_HYSTERESIS_PX,
  SHELL_BREAKPOINT_ORDER,
  breakpointResolverFor,
  minWidthAt,
  minWidthOfGrid,
  nextBreakpoint,
  resolveBreakpointForWidth,
  type ShellBreakpointResolver,
} from './breakpoint.ts';
