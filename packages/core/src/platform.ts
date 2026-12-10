import process from "node:process";

function abi(): string {
  if (process.platform === "win32") return "-msvc";
  if (process.platform !== "linux") return "";
  Object.assign(process.report, { excludeNetwork: true });
  const { header } = process.report.getReport() as {
    header: { glibcVersionRuntime?: string };
  };
  return header.glibcVersionRuntime == null ? "-musl" : "-gnu";
}

export const platform = `${process.platform}-${process.arch}${abi()}`;
