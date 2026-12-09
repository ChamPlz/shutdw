const { readFile } = require("node:fs/promises");

// node-gyp's streaming tar reader uses the v7 API. Its local-file reader
// accepts a verified header archive with tar v8 as well.
module.exports = async function prepareHeaders({ electronVersion }) {
  const version = electronVersion || require("electron/package.json").version;
  const { downloadArtifact } = await import("@electron/get");
  const options = {
    version,
    isGeneric: true,
    mirrorOptions: {
      resolveAssetURL: ({ artifactName }) =>
        `https://www.electronjs.org/headers/v${version}/${artifactName}`,
    },
  };
  const filename = `node-v${version}-headers.tar.gz`;
  const manifest = await downloadArtifact({ ...options, artifactName: "SHASUMS256.txt" });
  const entries = (await readFile(manifest, "utf8")).trim().split(/\r?\n/);
  // The headers manifest uses text-mode markers even for .tar.gz. Give
  // @electron/get the official digest explicitly so it hashes binary bytes.
  const entry = entries.map(line => line.trim().split(/\s+\*?/)).find(([, name]) => name === filename);
  if (!entry || !/^[a-f0-9]{64}$/.test(entry[0])) throw new Error("Checksum dos headers ausente");
  const archive = await downloadArtifact({ ...options, artifactName: filename, checksums: { [filename]: entry[0] } });
  process.env.npm_package_config_node_gyp_tarball = archive;
  return true;
};
