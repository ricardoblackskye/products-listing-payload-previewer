export interface WorkspacePackageInfo {
  readonly name: string;
  readonly ready: boolean;
}

export const TYPES_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/types",
  ready: true,
};
