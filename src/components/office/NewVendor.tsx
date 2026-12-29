"use client";
import Link from "next/link";
import { useState } from "react";
import PinCard from "./PinCard";
import type { VendorOptions } from "./types";
import VendorForm from "./VendorForm";

// /admin/vendors/new: the form, then the temporary PIN once the vendor is saved.
export default function NewVendor({ options }: { options: VendorOptions }) {
  const [done, setDone] = useState<{ id: number; code: string; phone: string; pin: string; name: string; business: string } | null>(null);
  const [formKey, setFormKey] = useState(0);

  if (done) {
    return (
      <div style={{ display: "grid", gap: 14 }}>
        <p className="o-mut" style={{ margin: 0 }}>
          <b style={{ color: "var(--ink)" }}>{done.business}</b> is vendor <b style={{ color: "var(--ink)" }}>{done.code}</b>. Next, add their vehicles on
          the vendor page.
        </p>
        <PinCard name={done.name} phone={done.phone} pin={done.pin} />
        <div className="o-acts">
          <Link className="o-btn pri" href={`/admin/vendors/${done.id}`}>
            Open vendor page and add vehicles
          </Link>
          <button
            className="o-btn"
            onClick={() => {
              setDone(null);
              setFormKey((k) => k + 1);
            }}
          >
            Register another vendor
          </button>
          <Link className="o-btn" href="/admin/vendors">
            All vendors
          </Link>
        </div>
      </div>
    );
  }

  return (
    <VendorForm
      key={formKey}
      options={options}
      onSaved={(r, v) => setDone({ id: r.id, code: r.code!, phone: r.phone!, pin: r.pin!, name: v.owner_name.trim(), business: v.business_name.trim() })}
      onCancel={undefined}
    />
  );
}
