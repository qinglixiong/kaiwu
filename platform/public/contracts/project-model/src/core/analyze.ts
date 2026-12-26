import type { Diagnostic, Result } from '../../../shared/types/index.js';
import type { ProjectManifest } from '../../types/index.js';
import { buildProjectGraph, type ProjectGraph } from './graph.ts';
import { validateProjectReferences } from './semantic.ts';

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) =>
    compareText(a.pointer ?? '', b.pointer ?? '')
    || compareText(a.code, b.code)
    || compareText(a.message, b.message));
}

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
