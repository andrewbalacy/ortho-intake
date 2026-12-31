import k1 from "@/data/simulation/v1/charts/k1.json";
import k2 from "@/data/simulation/v1/charts/k2.json";
import k3 from "@/data/simulation/v1/charts/k3.json";
import k4 from "@/data/simulation/v1/charts/k4.json";
import k5 from "@/data/simulation/v1/charts/k5.json";
import s1 from "@/data/simulation/v1/charts/s1.json";
import s2 from "@/data/simulation/v1/charts/s2.json";
import s3 from "@/data/simulation/v1/charts/s3.json";
import s4 from "@/data/simulation/v1/charts/s4.json";
import l1 from "@/data/simulation/v1/charts/l1.json";
import l2 from "@/data/simulation/v1/charts/l2.json";
import l3 from "@/data/simulation/v1/charts/l3.json";
import n1 from "@/data/simulation/v1/charts/n1.json";
import w1 from "@/data/simulation/v1/charts/w1.json";
import w2 from "@/data/simulation/v1/charts/w2.json";
import w3 from "@/data/simulation/v1/charts/w3.json";
import w4 from "@/data/simulation/v1/charts/w4.json";
import f1 from "@/data/simulation/v1/charts/f1.json";
import f2 from "@/data/simulation/v1/charts/f2.json";
import h1 from "@/data/simulation/v1/charts/h1.json";
import h2 from "@/data/simulation/v1/charts/h2.json";
import e1 from "@/data/simulation/v1/charts/e1.json";
import c1 from "@/data/simulation/v1/charts/c1.json";
import c2 from "@/data/simulation/v1/charts/c2.json";

// Every simulated chart, one FHIR Bundle per patient, in the order of the manifest.
export const CHARTS = [
  k1, k2, k3, k4, k5, s1, s2, s3, s4, l1, l2, l3,
  n1, w1, w2, w3, w4, f1, f2, h1, h2, e1, c1, c2,
];
