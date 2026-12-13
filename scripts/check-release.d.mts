export interface ReleaseOptions {
  dist?: string;
  packageLock?: string;
  assets?: string;
  licenses?: string;
}
export function checkBundle(directory: string): void;
export function checkLicenses(packageFile: string): void;
export function checkAssetLicenses(
  assetDirectory: string,
  licenseFile: string,
): void;
export function checkRelease(options?: ReleaseOptions): void;
