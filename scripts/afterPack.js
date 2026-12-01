const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const pkg = context.packager.appInfo;
  const exePath = path.join(context.appOutDir, `${pkg.productFilename}.exe`);
  const icoPath = path.join(context.packager.projectDir, 'assets', 'pulse.ico');

  if (!fs.existsSync(exePath)) {
    console.warn(`[afterPack] Executable not found at ${exePath}`);
    return;
  }

  const exeData = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  // Embed multi-resolution Pulse icon
  if (fs.existsSync(icoPath)) {
    const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
    const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
    const groupId = existingGroups.length > 0 ? existingGroups[0].id : 1;
    const lang = existingGroups.length > 0 ? existingGroups[0].lang : 1033;

    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      groupId,
      lang,
      iconFile.icons.map((item) => item.data)
    );
  }

  // Update PE VersionInfo metadata for Windows Explorer & Task Manager
  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    const [major = 1, minor = 0, patch = 0] = String(pkg.version || '1.0.0')
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
    const langEntry = vi.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };

    vi.setFileVersion(major, minor, patch, 0, langEntry.lang);
    vi.setProductVersion(major, minor, patch, 0, langEntry.lang);
    vi.setStringValues(langEntry, {
      CompanyName: 'Danny Rudd',
      FileDescription: pkg.description || 'Pulse — Multi-platform desktop music player',
      FileVersion: `${major}.${minor}.${patch}.0`,
      InternalName: pkg.productName || 'Pulse',
      LegalCopyright: `Copyright © ${new Date().getFullYear()} Danny Rudd`,
      OriginalFilename: `${pkg.productFilename}.exe`,
      ProductName: pkg.productName || 'Pulse',
      ProductVersion: `${major}.${minor}.${patch}`,
    });
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  const outBuffer = Buffer.from(exe.generate());
  fs.writeFileSync(exePath, outBuffer);
  console.log(`[afterPack] Embedded Windows icon & metadata into ${exePath}`);
};
