"use client";

import { useState, type FormEvent } from "react";
import { api, inr } from "./api";
import { useToast } from "./useToast";

export type CatalogModelAdmin = {
  id: string;
  type: "scooter" | "motorcycle";
  name: string;
  engine_cc: number;
  transmission: string;
  spec: string;
  model_year: number | null;
  condition: "good" | "very_good" | "like_new";
  price_per_day: number;
  deposit: number;
  image: string | null;
  sort_order: number;
  is_active: boolean;
};

export type CatalogAreaAdmin = {
  id: string;
  name: string;
  delivery_fee: number;
  sort_order: number;
  is_active: boolean;
};

export default function CatalogManager({
  initialModels,
  initialAreas,
}: {
  initialModels: CatalogModelAdmin[];
  initialAreas: CatalogAreaAdmin[];
}) {
  const [models, setModels] = useState(initialModels);
  const [areas, setAreas] = useState(initialAreas);
  const [busy, setBusy] = useState<string | null>(null);
  const [newArea, setNewArea] = useState({ id: "", name: "", delivery_fee: "99", sort_order: "10" });
  const { show, node: toast } = useToast();

  async function saveModel(id: string, patch: Partial<CatalogModelAdmin>) {
    setBusy(`m-${id}`);
    try {
      const res = await api<{ model: CatalogModelAdmin }>(`/api/admin/catalog/models/${encodeURIComponent(id)}`, "PATCH", patch);
      setModels((list) => list.map((m) => (m.id === id ? res.model : m)));
      show(`Saved ${res.model.name}`);
    } catch (e) {
      show((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  }

  async function saveArea(id: string, patch: Partial<CatalogAreaAdmin>) {
    setBusy(`a-${id}`);
    try {
      const res = await api<{ area: CatalogAreaAdmin }>(`/api/admin/catalog/areas/${encodeURIComponent(id)}`, "PATCH", patch);
      setAreas((list) => list.map((a) => (a.id === id ? res.area : a)));
      show(`Saved ${res.area.name}`);
    } catch (e) {
      show((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  }

  async function addArea(e: FormEvent) {
    e.preventDefault();
    setBusy("new-area");
    try {
      const res = await api<{ area: CatalogAreaAdmin }>("/api/admin/catalog/areas", "POST", {
        id: newArea.id,
        name: newArea.name,
        delivery_fee: Number(newArea.delivery_fee || 0),
        sort_order: Number(newArea.sort_order || 10),
        is_active: true,
      });
      setAreas((list) => [...list, res.area].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)));
      setNewArea({ id: "", name: "", delivery_fee: "0", sort_order: "10" });
      show(`Added ${res.area.name}`);
    } catch (err) {
      show((err as Error).message, true);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <section className="o-card">
        <div className="o-sec-h">
          <div>
            <h2>Vehicle models &amp; pricing</h2>
            <p className="o-mut o-small" style={{ margin: "4px 0 0" }}>
              Daily prices must end in 99 (e.g. ₹399, ₹499, ₹599). Changes show on the website right away.
            </p>
          </div>
        </div>
        <table className="o-table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Type</th>
              <th>Price / day (₹)</th>
              <th>Deposit (₹)</th>
              <th>Condition</th>
              <th>Visible</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {models.map((m) => (
              <ModelRow key={m.id} m={m} busy={busy === `m-${m.id}`} onSave={(p) => saveModel(m.id, p)} />
            ))}
          </tbody>
        </table>
      </section>

      <section className="o-card">
        <div className="o-sec-h">
          <div>
            <h2>Delivery areas &amp; fees</h2>
            <p className="o-mut o-small" style={{ margin: "4px 0 0" }}>
              Controls the &ldquo;Staying near&rdquo; dropdown and delivery fees on the website. The fee is one way, for
              one vehicle: a &ldquo;Bring it to me&rdquo; booking pays it twice (drop-off and collection) for every vehicle.
            </p>
          </div>
        </div>
        <table className="o-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Area name</th>
              <th>One-way fee per vehicle (₹)</th>
              <th>Order</th>
              <th>Active</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => (
              <AreaRow key={a.id} a={a} busy={busy === `a-${a.id}`} onSave={(p) => saveArea(a.id, p)} />
            ))}
          </tbody>
        </table>

        <form
          onSubmit={addArea}
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            alignItems: "flex-end",
            marginTop: 18,
            paddingTop: 16,
            borderTop: "1px solid var(--line)",
          }}
        >
          <label className="o-field" style={{ width: 150 }}>
            Area ID
            <input
              required
              placeholder="nadesar"
              value={newArea.id}
              onChange={(e) => setNewArea({ ...newArea, id: e.target.value.toLowerCase() })}
            />
          </label>
          <label className="o-field" style={{ flex: 1, minWidth: 180 }}>
            Display name
            <input
              required
              placeholder="Nadesar / Mint House"
              value={newArea.name}
              onChange={(e) => setNewArea({ ...newArea, name: e.target.value })}
            />
          </label>
          <label className="o-field" style={{ width: 120 }}>
            Fee (₹)
            <input
              type="number"
              min={0}
              value={newArea.delivery_fee}
              onChange={(e) => setNewArea({ ...newArea, delivery_fee: e.target.value })}
            />
          </label>
          <label className="o-field" style={{ width: 90 }}>
            Order
            <input
              type="number"
              min={0}
              value={newArea.sort_order}
              onChange={(e) => setNewArea({ ...newArea, sort_order: e.target.value })}
            />
          </label>
          <button type="submit" className="o-btn pri" disabled={busy === "new-area"}>
            {busy === "new-area" ? "Adding…" : "Add area"}
          </button>
        </form>
      </section>
      {toast}
    </div>
  );
}

function ModelRow({
  m,
  busy,
  onSave,
}: {
  m: CatalogModelAdmin;
  busy: boolean;
  onSave: (patch: Partial<CatalogModelAdmin>) => void;
}) {
  const [price, setPrice] = useState(String(m.price_per_day));
  const [deposit, setDeposit] = useState(String(m.deposit));
  const [condition, setCondition] = useState(m.condition);
  const [active, setActive] = useState(m.is_active);
  const dirty =
    Number(price) !== m.price_per_day ||
    Number(deposit) !== m.deposit ||
    condition !== m.condition ||
    active !== m.is_active;

  return (
    <tr style={{ cursor: "default" }}>
      <td>
        <b>{m.name}</b>
        <div className="o-mut o-small">{m.spec}</div>
      </td>
      <td style={{ textTransform: "capitalize" }}>{m.type}</td>
      <td>
        <input
          type="number"
          step={100}
          min={99}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          style={{ width: 90, minHeight: 34, padding: "4px 8px", border: "1px solid var(--line)", borderRadius: 8 }}
        />
      </td>
      <td>
        <input
          type="number"
          min={0}
          value={deposit}
          onChange={(e) => setDeposit(e.target.value)}
          style={{ width: 90, minHeight: 34, padding: "4px 8px", border: "1px solid var(--line)", borderRadius: 8 }}
        />
      </td>
      <td>
        <select
          value={condition}
          onChange={(e) => setCondition(e.target.value as CatalogModelAdmin["condition"])}
          style={{ minHeight: 34, padding: "4px 8px", border: "1px solid var(--line)", borderRadius: 8 }}
        >
          <option value="good">Good</option>
          <option value="very_good">Very good</option>
          <option value="like_new">Like new</option>
        </select>
      </td>
      <td>
        <button
          type="button"
          className="o-switch"
          role="switch"
          aria-checked={active}
          aria-label={`${m.name} active`}
          onClick={() => setActive((v) => !v)}
        />
      </td>
      <td>
        <button
          type="button"
          className={`o-btn sm${dirty ? " pri" : ""}`}
          disabled={busy || !dirty}
          onClick={() =>
            onSave({
              price_per_day: Number(price),
              deposit: Number(deposit),
              condition,
              is_active: active,
            })
          }
        >
          {busy ? "Saving…" : dirty ? "Save" : inr(m.price_per_day)}
        </button>
      </td>
    </tr>
  );
}

function AreaRow({
  a,
  busy,
  onSave,
}: {
  a: CatalogAreaAdmin;
  busy: boolean;
  onSave: (patch: Partial<CatalogAreaAdmin>) => void;
}) {
  const [name, setName] = useState(a.name);
  const [fee, setFee] = useState(String(a.delivery_fee));
  const [order, setOrder] = useState(String(a.sort_order));
  const [active, setActive] = useState(a.is_active);
  const dirty = name !== a.name || Number(fee) !== a.delivery_fee || Number(order) !== a.sort_order || active !== a.is_active;

  return (
    <tr style={{ cursor: "default" }}>
      <td>
        <span className="code">{a.id}</span>
      </td>
      <td>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ width: "100%", minWidth: 160, minHeight: 34, padding: "4px 8px", border: "1px solid var(--line)", borderRadius: 8 }}
        />
      </td>
      <td>
        <input
          type="number"
          min={0}
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          style={{ width: 90, minHeight: 34, padding: "4px 8px", border: "1px solid var(--line)", borderRadius: 8 }}
        />
      </td>
      <td>
        <input
          type="number"
          min={0}
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          style={{ width: 70, minHeight: 34, padding: "4px 8px", border: "1px solid var(--line)", borderRadius: 8 }}
        />
      </td>
      <td>
        <button
          type="button"
          className="o-switch"
          role="switch"
          aria-checked={active}
          aria-label={`${a.name} active`}
          onClick={() => setActive((v) => !v)}
        />
      </td>
      <td>
        <button
          type="button"
          className={`o-btn sm${dirty ? " pri" : ""}`}
          disabled={busy || !dirty}
          onClick={() =>
            onSave({
              name: name.trim(),
              delivery_fee: Number(fee),
              sort_order: Number(order),
              is_active: active,
            })
          }
        >
          {busy ? "Saving…" : dirty ? "Save" : "Saved"}
        </button>
      </td>
    </tr>
  );
}

