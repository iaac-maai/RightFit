// Adding a package on the site: its form and attachments go, one file at a time, into the project's private storage
// (worker/upload.ts). The package then waits to be read; its review appears once RightFit's reader has read it.
// Several .zip files chosen at once: each zip becomes its own package, and the packages are sent and read one after
// another (worker/read.ts), with each one's outcome listed as it ends.
import { useState, type FormEvent } from "react";
import { post } from "../api";
import { plural } from "../format";
import { Modal } from "../ui";
import { ACCEPT, expand } from "../unzip";

export function AddPackage({ projectId, code, open, onClose, onDone }: {
  projectId: string; code?: string; open: boolean; onClose: () => void; onDone: (code: string) => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [outcomes, setOutcomes] = useState<string[]>([]); // one line per zip, when several are added at once
  const zips = files.filter((f) => f.name.toLowerCase().endsWith(".zip"));
  const many = !code && zips.length > 1;

  // A package's files: made into a new package unless `into` is given; `say` shows how far it has got
  const send = async (toSend: File[], into: string | undefined, form: string, say: (s: string) => void) => {
    say("Making the package…");
    const at = into ?? (await post<{ code: string }>(`/api/projects/${projectId}/packages/new`, { form })).code;
    for (const [i, f] of toSend.entries()) {
      say(`Sending ${i + 1} of ${toSend.length}: ${f.name}`);
      const res = await fetch(`/api/projects/${projectId}/packages/${at}/upload/${encodeURIComponent(f.name)}${i === toSend.length - 1 ? `?last=${toSend.length}` : ""}`, {
        method: "PUT", body: f, credentials: "same-origin", headers: { "Content-Type": f.type || "application/octet-stream" },
      });
      if (!res.ok) {
        const said = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(`${f.name}: ${said.error ?? `the server answered ${res.status}`}`);
      }
    }
    return at;
  };

  // Each zip its own package, sent then read; a zip that fails is listed and the next one goes on
  const addMany = async () => {
    const done: string[] = [];
    for (const [n, z] of zips.entries()) {
      const head = `Package ${n + 1} of ${zips.length} (${z.name}): `;
      let at = "";
      try {
        setBusy(`${head}opening the zip…`);
        const toSend = await expand([z]);
        if (!toSend.length) throw new Error("it holds no PDF, Excel, Word or image file.");
        at = await send(toSend, undefined, "", (s) => setBusy(head + s));
        setBusy(`${head}RightFit is reading it, a few minutes…`);
        await post(`/api/projects/${projectId}/packages/${at}/read`);
        done.push(`${z.name}: read as ${at}.`);
      } catch (err) {
        done.push(`${z.name}: ${at ? `${at} added, not read. ` : ""}${(err as Error).message}`);
      }
      setOutcomes([...done]);
    }
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!files.length) { setProblem("Choose the form and its attachments."); return; }
    if (many && zips.length < files.length) { setProblem("With several zips, choose only the zips: each one is a package."); return; }
    const form = String(new FormData(e.currentTarget).get("form") ?? "");
    setProblem("");
    try {
      if (many) { setOutcomes([]); await addMany(); setFiles([]); return; }
      setBusy("Opening the zip…");
      const toSend = await expand(files);
      if (!toSend.length) throw new Error("The zip holds no PDF, Excel, Word or image file.");
      const into = await send(toSend, code, form, setBusy);
      setFiles([]);
      onDone(into);
    } catch (err) {
      setProblem(`${(err as Error).message} The files sent before it are kept; send the rest again.`);
    } finally {
      setBusy("");
    }
  };

  // After several zips the list of packages has changed, so it is loaded again
  const close = () => { if (outcomes.length) window.location.reload(); else onClose(); };

  return (
    <Modal open={open} onClose={() => (busy ? undefined : close())} title={code ? `Add files to ${code}` : "Add a package"}>
      <form className="stack" onSubmit={(e) => void submit(e)}>
        <p className="fine">
          The MAF form and every attachment: PDF, Excel, Word or images, up to 60 MB each, or the whole package as one .zip. Several .zip files chosen at once make one package each, and RightFit reads them one
          after another: keep this page open until the list below says each one is done. They go into this project's private
          storage. The package then waits to be read: open it and press Read with RightFit, and its review appears there.
        </p>
        {!code && !many && (
          <label className="field"><span className="lab">Form number, if you know it</span>
            <input type="text" name="form" maxLength={40} placeholder="e.g. IS 016" autoComplete="off" />
          </label>
        )}
        <label className="field"><span className="lab">Files</span>
          <input type="file" multiple accept={`${ACCEPT},.zip`} onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        </label>
        {files.length > 0 && <p className="fine">{plural(files.length, "file", "files")}, {Math.ceil(files.reduce((n, f) => n + f.size, 0) / 1048576)} MB</p>}
        {busy && <p className="fine" role="status">{busy}</p>}
        {outcomes.length > 0 && <ul className="fine" aria-label="Packages added">{outcomes.map((o) => <li key={o}>{o}</li>)}</ul>}
        {problem && <p className="err" role="alert">{problem}</p>}
        <div className="actions">
          <button type="submit" className="btn p" disabled={Boolean(busy)}>{code ? "Send the files" : many ? `Add and read ${zips.length} packages` : "Add the package"}</button>
          <button type="button" className="link" disabled={Boolean(busy)} onClick={close}>{outcomes.length ? "Close" : "Cancel"}</button>
        </div>
      </form>
    </Modal>
  );
}
