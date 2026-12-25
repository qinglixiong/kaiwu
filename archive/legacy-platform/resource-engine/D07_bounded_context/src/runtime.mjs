export function isProjectRuntimeRegistry(value) {
    return Boolean(value && typeof value === 'object' && value.kind === 'project-runtimes');
}
export function runtimeForPath(registry, projectId) {
    return (projectId && registry.runtimes[projectId]) || registry.runtimes[registry.defaultProject];
}
