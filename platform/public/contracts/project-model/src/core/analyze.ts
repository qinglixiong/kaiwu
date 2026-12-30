import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { buildProjectGraph, type ProjectGraph } from './graph.ts';
import { validateProjectReferences } from './semantic.ts';
import { sortDiagnostics } from '../../../shared/src/diagnostics.ts';

/** Analyze an already structurally validated Project Manifest without IO. */
export function analyzeProjectManifest(manifest: ProjectManifest): Result<ProjectGraph> {
  const semantic = validateProjectReferences(manifest);
  if (semantic.diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics: sortDiagnostics(semantic.diagnostics) };
  }

  const graphResult = buildProjectGraph(manifest);
  const diagnostics = sortDiagnostics([...semantic.diagnostics, ...graphResult.diagnostics]);
  if (graphResult.graph === undefined || diagnostics.some((item) => item.severity === 'error')) {
    return { ok: false, diagnostics };
  }

  return { ok: true, value: graphResult.graph, diagnostics };
}
