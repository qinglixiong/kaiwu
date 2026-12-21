/**
 * 驾驶舱浏览器读缓存策略（项目声明，地基通用缓存消费）。
 * - reads：读方法及 TTL / stale 窗口；切页先命中内存，过期后后台刷新或网络失败时兜底旧数据。
 * - writes：写操作成功后失效的读资源，避免读到自己刚改过的旧快照。
 * - bypass：敏感或特殊方法明确不缓存（例如凭据明文、运行时环境变量、运行时解析）。
 */
import type { RemoteCachePolicy } from '@kernel/ports/assembly.ts'

const MINUTE = 60_000

export const REMOTE_CACHE_POLICY: RemoteCachePolicy = {
  reads: {
    // 帮助文档：低频变化，读多写少
    getHelpTree: { ttlMs: 5 * MINUTE, staleMs: 30 * MINUTE },
    listHelpAtoms: { ttlMs: 5 * MINUTE, staleMs: 30 * MINUTE },
    getHelpDoc: { ttlMs: 5 * MINUTE, staleMs: 30 * MINUTE },

    // 项目与工作台
    listProjects: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    listArchivedProjects: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    listOverviews: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    getProject: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    findProject: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    findProjectByRuntimeId: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    brief: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    workbench: { ttlMs: 20_000, staleMs: 3 * MINUTE },
    getStatus: { ttlMs: 15_000, staleMs: 2 * MINUTE },

    // 任务 / 进展 / 决策 / 工作区
    getTask: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    listTasks: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    listActiveTasks: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    listProgress: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    listDecisions: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    listWorkspaces: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    listLogs: { ttlMs: 15_000, staleMs: 2 * MINUTE },

    // 服务与配置
    listProjectServices: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    listAllProjectServices: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    listServiceHistory: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    listDueServices: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    getServiceReferences: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    getProjectConfig: { ttlMs: 30_000, staleMs: 5 * MINUTE },

    // 控制面
    listControlPlanes: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    getControlPlane: { ttlMs: 30_000, staleMs: 5 * MINUTE },

    // 流水
    searchLedger: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    searchLedgerPage: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    searchLedgerGroups: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    searchLedgerKeys: { ttlMs: 15_000, staleMs: 2 * MINUTE },
    listLedgerCategories: { ttlMs: 60_000, staleMs: 10 * MINUTE },
    ledgerStats: { ttlMs: 15_000, staleMs: 2 * MINUTE },

    // 交付物
    listArtifacts: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    artifactChain: { ttlMs: 30_000, staleMs: 5 * MINUTE },
    hasAudit: { ttlMs: 30_000, staleMs: 5 * MINUTE },
  },
  writes: {
    registerProject: '*',
    rotateRuntimeId: ['getProject', 'listProjects', 'listOverviews', 'workbench', 'resolveRuntime'],
    archiveProject: ['getProject', 'listProjects', 'listOverviews', 'workbench', 'resolveRuntime', 'findProject', 'findProjectByRuntimeId'],
    restoreProject: ['getProject', 'listProjects', 'listOverviews', 'workbench', 'resolveRuntime', 'findProject', 'findProjectByRuntimeId'],
    reportProgress: ['workbench', 'getStatus', 'listProgress', 'brief'],
    createTask: ['workbench', 'getStatus', 'listTasks', 'listActiveTasks'],
    updateTask: ['workbench', 'getStatus', 'getTask', 'listTasks', 'listActiveTasks'],
    claim: ['workbench', 'getStatus', 'getTask', 'listTasks', 'listActiveTasks'],
    renewLease: ['workbench', 'getTask', 'listActiveTasks'],
    release: ['workbench', 'getTask', 'listTasks', 'listActiveTasks', 'getStatus'],
    forceReleaseTask: ['workbench', 'getTask', 'listTasks', 'listActiveTasks', 'getStatus'],
    startWork: ['workbench', 'getTask', 'listTasks', 'listActiveTasks', 'getStatus'],
    finishWork: ['workbench', 'getTask', 'listTasks', 'listActiveTasks', 'getStatus', 'listProgress'],
    addProgress: ['workbench', 'getTask', 'listProgress', 'getStatus'],
    addDecision: ['workbench', 'listDecisions'],
    checkin: ['workbench', 'getProject', 'brief', 'listProjects', 'listWorkspaces'],
    checkout: ['workbench', 'getProject', 'brief', 'listProjects', 'listWorkspaces'],
    log: ['workbench', 'listLogs', 'searchLedger', 'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys', 'ledgerStats'],
    registerProjectService: ['workbench', 'listProjectServices', 'listAllProjectServices', 'listServiceHistory', 'getServiceReferences', 'listDueServices', 'getProjectConfig'],
    updateProjectService: ['workbench', 'listProjectServices', 'listAllProjectServices', 'listServiceHistory', 'getServiceReferences', 'listDueServices', 'getProjectConfig'],
    removeProjectService: ['workbench', 'listProjectServices', 'listAllProjectServices', 'listServiceHistory', 'getServiceReferences', 'listDueServices', 'getProjectConfig'],
    setConfigItem: ['workbench', 'getProjectConfig', 'getServiceReferences', 'listDueServices'],
    removeConfigItem: ['workbench', 'getProjectConfig', 'getServiceReferences', 'listDueServices'],
    upsertHelpDoc: ['getHelpDoc'],
    upsertHelpAtom: ['getHelpTree', 'listHelpAtoms', 'getHelpDoc'],
    moveHelpAtom: ['getHelpTree', 'listHelpAtoms'],
    removeHelpAtom: ['getHelpTree', 'listHelpAtoms', 'getHelpDoc'],
    upsertControlPlane: ['listControlPlanes', 'getControlPlane'],
    addLedgerCategory: ['listLedgerCategories', 'ledgerStats', 'searchLedger', 'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys'],
    updateLedgerCategory: ['listLedgerCategories', 'ledgerStats', 'searchLedger', 'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys'],
    setLedgerRule: ['listLedgerCategories'],
    sweepLedger: ['listLedgerCategories', 'ledgerStats', 'searchLedger', 'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys'],
    appendLedger: ['searchLedger', 'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys', 'ledgerStats', 'listLedgerCategories', 'listLogs'],
    setLedgerStatus: ['searchLedger', 'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys', 'ledgerStats', 'listLedgerCategories'],
    replyLedger: ['searchLedger', 'searchLedgerPage', 'searchLedgerGroups', 'searchLedgerKeys', 'ledgerStats', 'listLedgerCategories'],
    registerArtifact: ['listArtifacts', 'artifactChain', 'hasAudit'],
  },
  bypass: ['revealProjectServiceSecret', 'buildConfig', 'resolveRuntime', 'getTableViewSync', 'saveTableViewSync'],
}
