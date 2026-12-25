import assert from "node:assert/strict";
import crypto from "node:crypto";
import { connectPgClient } from "../../scripts/pg-connect.mjs";

async function main() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error("ERROR: DATABASE_URL is required to run integration tests.");
    process.exit(1);
  }

  const client = await connectPgClient([url]);
  const wsId = "11111111-1111-4111-8111-111111111111";
  const adminId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const staffId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
  const batchId = "33333333-3333-4333-8333-333333333301";
  const admNo = `INT-TEST-${Date.now()}`;

  let enquiryId = null;
  let studentId = null;
  let enrollmentId = null;
  let obligationId = null;
  let paymentId = null;

  try {
    // 1. Verify seeded workspace
    const wsRes = await client.query(
      "SELECT name FROM public.workspaces WHERE id = $1",
      [wsId]
    );
    assert.equal(wsRes.rows[0]?.name, "Summit Learning Centre");

    // 2. Create enquiry and convert atomically into student + enrollment + ₹15,000 fee
    const enqRes = await client.query(
      `INSERT INTO public.enquiries (workspace_id, full_name, contact, source, status)
       VALUES ($1, 'Integration Enquiry Demo', '9000099999', 'walk_in', 'new')
       RETURNING id`,
      [wsId]
    );
    enquiryId = enqRes.rows[0].id;

    const admitRes = await client.query(
      `SELECT public.admit_student($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, NULL, NULL, NULL, $7::bigint, NULL, 'Integration Fee', $8::uuid) AS res`,
      [wsId, staffId, admNo, "Integration Enquiry Demo", "9000099999", batchId, 1500000, enquiryId]
    );
    const admitted = admitRes.rows[0].res;
    studentId = admitted.student_id;
    enrollmentId = admitted.enrollment_id;
    obligationId = admitted.obligation_id;
    assert.ok(studentId && enrollmentId && obligationId);

    // Duplicate conversion of same enquiry must fail
    await assert.rejects(
      client.query(
        `SELECT public.admit_student($1::uuid, $2::uuid, $3, $4, $5, $6::uuid, NULL, NULL, NULL, 0, NULL, 'Integration Fee', $7::uuid)`,
        [wsId, staffId, `${admNo}-DUP`, "Dup", "9000099999", batchId, enquiryId]
      )
    );

    // 3. Attendance save + upsert
    const todayRes = await client.query(
      "SELECT public.current_institute_date($1::uuid)::text AS today",
      [wsId]
    );
    const today = todayRes.rows[0].today;
    await client.query(
      "SELECT public.save_attendance($1::uuid, $2::uuid, $3::uuid, $4::date, $5::jsonb)",
      [
        wsId,
        staffId,
        batchId,
        today,
        JSON.stringify([{ enrollment_id: enrollmentId, status: "present" }]),
      ]
    );
    await client.query(
      "SELECT public.save_attendance($1::uuid, $2::uuid, $3::uuid, $4::date, $5::jsonb)",
      [
        wsId,
        staffId,
        batchId,
        today,
        JSON.stringify([{ enrollment_id: enrollmentId, status: "late" }]),
      ]
    );
    const attCheck = await client.query(
      "SELECT status FROM public.attendance WHERE enrollment_id = $1 AND attendance_date = $2::date",
      [enrollmentId, today]
    );
    assert.equal(attCheck.rows.length, 1);
    assert.equal(attCheck.rows[0].status, "late");

    // 4. Partial payment ₹10,000 -> ₹5,000 outstanding + idempotent replay + overpayment rejection
    const idemKey = `int-idem-${crypto.randomUUID()}`;
    const ref = `INT-RCPT-${Date.now()}`;
    const payRes = await client.query(
      `SELECT public.record_payment($1::uuid, $2::uuid, $3::uuid, $4::bigint, 'upi'::public.payment_method, $5, $6) AS res`,
      [wsId, staffId, obligationId, 1000000, ref, idemKey]
    );
    paymentId = payRes.rows[0].res.payment_id;
    assert.equal(Number(payRes.rows[0].res.outstanding_paise), 500000);

    const replayRes = await client.query(
      `SELECT public.record_payment($1::uuid, $2::uuid, $3::uuid, $4::bigint, 'upi'::public.payment_method, $5, $6) AS res`,
      [wsId, staffId, obligationId, 1000000, ref, idemKey]
    );
    assert.equal(replayRes.rows[0].res.idempotent_replay, true);

    await assert.rejects(
      client.query(
        `SELECT public.record_payment($1::uuid, $2::uuid, $3::uuid, $4::bigint, 'upi'::public.payment_method, $5, $6)`,
        [wsId, staffId, obligationId, 600000, `${ref}-OVER`, `int-over-${crypto.randomUUID()}`]
      )
    );

    // 5. Staff cannot void payment; admin can void and balance restores to ₹15,000
    await assert.rejects(
      client.query(
        `SELECT public.void_payment($1::uuid, $2::uuid, $3::uuid, 'Staff attempt')`,
        [wsId, staffId, paymentId]
      )
    );

    await client.query(
      `SELECT public.void_payment($1::uuid, $2::uuid, $3::uuid, 'Integration test void')`,
      [wsId, adminId, paymentId]
    );

    const balCheck = await client.query(
      "SELECT posted_paid_paise, outstanding_paise FROM public.v_fee_balances WHERE obligation_id = $1",
      [obligationId]
    );
    assert.equal(Number(balCheck.rows[0].posted_paid_paise), 0);
    assert.equal(Number(balCheck.rows[0].outstanding_paise), 1500000);

    // 6. Dashboard metrics query succeeds and returns consistent totals
    const dashRes = await client.query(
      "SELECT public.get_dashboard_metrics($1::uuid) AS m",
      [wsId]
    );
    assert.ok(Number(dashRes.rows[0].m.active_students_count) >= 16);

    console.log(
      "INTEGRATION_TEST_PASS: Enquiry conversion, attendance upsert, partial payment, idempotency, overpayment, RBAC void, and dashboard metrics verified."
    );
  } finally {
    if (paymentId) {
      await client.query("DELETE FROM public.audit_events WHERE entity_id = $1", [paymentId]);
      await client.query("DELETE FROM public.payments WHERE id = $1", [paymentId]);
    }
    if (obligationId) {
      await client.query("DELETE FROM public.fee_obligations WHERE id = $1", [obligationId]);
    }
    if (enrollmentId) {
      await client.query("DELETE FROM public.attendance WHERE enrollment_id = $1", [enrollmentId]);
      await client.query("DELETE FROM public.enrollments WHERE id = $1", [enrollmentId]);
    }
    if (enquiryId) {
      await client.query("DELETE FROM public.audit_events WHERE entity_id = $1", [enquiryId]);
      await client.query("DELETE FROM public.enquiries WHERE id = $1", [enquiryId]);
    }
    if (studentId) {
      await client.query("DELETE FROM public.audit_events WHERE entity_id = $1", [studentId]);
      await client.query("DELETE FROM public.students WHERE id = $1", [studentId]);
    }
    await client.end();
  }
}

main().catch((err) => {
  console.error("INTEGRATION_TEST_FAIL:", err);
  process.exit(1);
});
