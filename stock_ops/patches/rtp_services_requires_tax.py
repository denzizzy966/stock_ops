# Sekali jalan: tujuan "Pembayaran Jasa" yang sudah ada menjadi Wajib Pajak (PPh / WHT).
# Setelah ini Finance bebas mengubahnya di master Request to Pay Purpose (tidak ditimpa lagi).
import frappe

SERVICES = "Payment For Services / Pembayaran Jasa"


def execute():
	if not frappe.db.exists("DocType", "Request to Pay Purpose"):
		return
	if not frappe.get_meta("Request to Pay Purpose").has_field("requires_tax"):
		return
	if frappe.db.exists("Request to Pay Purpose", SERVICES):
		frappe.db.set_value("Request to Pay Purpose", SERVICES, "requires_tax", 1, update_modified=False)
