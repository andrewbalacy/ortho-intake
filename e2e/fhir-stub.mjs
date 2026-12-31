// A stand-in FHIR server for the browser tests. Every record is invented.
// POST /__control sets how it behaves; GET /__requests lists what the app asked for.
import { createServer } from "node:http";

const PORT = Number(process.env.FHIR_STUB_PORT ?? 4010);

const patients = [
  { id: "p-ada", given: "Ada", family: "Stone", condition: "Osteoarthritis of knee" },
  { id: "p-ben", given: "Ben", family: "Rivers", condition: "Prediabetes" },
  { id: "p-cam", given: "Cam", family: "Fields", condition: "Anemia" },
  { id: "p-dee", given: "Dee", family: "Woods", condition: "Hyperlipidemia" },
];

// delay: ms for every response. slow: ms per patient id. fail: list of
// "Resource" or "Resource/patient-id" that answer 503. hang: same, never answers.
const defaults = { delay: 20, slow: {}, fail: [], hang: [] };
let control = { ...defaults };
let requests = [];

const toPatient = (p) => ({
  resourceType: "Patient",
  id: p.id,
  name: [{ use: "official", given: [p.given], family: p.family }],
  birthDate: "1970-01-01",
  gender: "unknown",
});
const bundle = (...resources) => ({
  resourceType: "Bundle",
  entry: resources.map((resource) => ({ resource })),
});

function answer(resource, id) {
  const patient = patients.find((p) => p.id === id);
  if (resource === "Patient") return id ? patient && toPatient(patient) : bundle(...patients.map(toPatient));
  if (resource === "Condition") {
    return bundle({
      resourceType: "Condition",
      id: `c-${id}`,
      code: { text: patient.condition },
      onsetDateTime: "2019-02-03",
      encounter: { reference: `Encounter/e-${id}` },
    });
  }
  if (resource === "Encounter") {
    return bundle({
      resourceType: "Encounter",
      id: `e-${id}`,
      class: { code: "AMB" },
      type: [{ text: `Visit for ${patient.given}` }],
      period: { start: "2024-05-01" },
    });
  }
  return bundle();
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://stub");
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  if (url.pathname === "/__requests") return send(200, requests);
  if (url.pathname === "/__control") {
    let body = "";
    for await (const chunk of req) body += chunk;
    control = { ...defaults, ...JSON.parse(body || "{}") };
    requests = [];
    return send(200, control);
  }

  const [, resource, pathId] = url.pathname.split("/");
  const id = pathId ?? url.searchParams.get("patient") ?? undefined;
  const matches = (rules) => rules.includes(resource) || rules.includes(`${resource}/${id}`);
  requests.push(url.pathname + url.search);

  if (matches(control.hang)) return;
  const failing = matches(control.fail);
  setTimeout(() => {
    if (failing) return send(503, { resourceType: "OperationOutcome" });
    const body = answer(resource, id);
    return body ? send(200, body) : send(404, { resourceType: "OperationOutcome" });
  }, control.slow[id] ?? control.delay);
}).listen(PORT);
