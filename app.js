
const $ = id => document.getElementById(id);

const COLORS = {
    primary: "#C90078",
    pink: "#F66BBE",
    blush: "#FCE7F3",
    light: "#FFF5FA",
    text: "#382332",
    muted: "#927687",
    border: "#F0DCE8",
    white: "#FFFFFF"
};

const money = value =>
    new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP"
    }).format(value);

const num = value =>
    Number.isFinite(Number(value))
        ? Math.max(0, Number(value))
        : 0;

const round = value =>
    Math.round(value * 100) / 100;

function today() {
    const d = new Date();

    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0")
    ].join("-");
}

function read(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
        return fallback;
    }
}

function write(key, data) {
    try {
        localStorage.setItem(key, JSON.stringify(data));
        return true;
    } catch {
        toast("Unable to save. Storage may be full.");
        return false;
    }
}

let records = read("fb_records", []);
let settings = read("fb_settings", {});
let sequences = read("fb_sequences", {
    INV: 1,
    RCT: 1
});

let editingId = null;
let editingType = null;
let toastTimer;

const settingsFields = [
    "address",
    "contact",
    "paymentMethod",
    "accountName",
    "accountNumber"
];

const documentFields = [
    "type",
    "invoiceNumber",
    "customer",
    "orderId",
    "date",
    "dueDate",
    "terms",
    "discount",
    "shipping",
    "paid",
    "notes"
];

const canvas = $("invoiceCanvas");
const ctx = canvas.getContext("2d");

const logo = new Image();

logo.onload = () => render();
logo.src = "assets/logo.png";

// NOTIFICATIONS

function toast(message) {
    $("toast").textContent = message;
    $("toast").classList.add("visible");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        $("toast").classList.remove("visible");
    }, 2500);
}

// NAVIGATION

function showPage(page) {
    document.querySelectorAll(".page").forEach(section => {
        section.classList.toggle(
            "active", section.id === page
        );
    });

    document.querySelectorAll(".bottom-nav button")
        .forEach(button => {
            button.classList.toggle(
                "selected",
                button.dataset.page === page
            );
        });

    if (page === "home") updateDashboard();
    if (page === "history") showHistory();
    if (page === "editor") render();

    window.scrollTo(0, 0);
}

// SETTINGS

function loadSettings() {
    settingsFields.forEach(field => {
        if (settings[field] !== undefined) {
            $(field).value = settings[field];
        }
    });
}

function saveSettings() {
    const updated = {};

    settingsFields.forEach(field => {
        updated[field] = $(field).value.trim();
    });

    if (write("fb_settings", updated)) {
        settings = updated;
        toast("Business settings saved!");
        render();
    }
}

// DOCUMENT NUMBER

function nextNumber(type) {
    const highest = records.reduce((max, record) => {
        if (record.type !== type) return max;

        const value = Number(
            record.invoiceNumber.split("-").pop()
        );

        return Math.max(max, value || 0);
    }, 0);

    const next = Math.max(
        highest + 1,
        sequences[type] || 1
    );

    return `FB-${type}-${String(next).padStart(5, "0")}`;
}

$("type").addEventListener("change", () => {
    if (editingId && $("type").value !== editingType) {
        $("type").value = editingType;
        toast("Create a new document to change its type.");
    } else if (!editingId) {
        $("invoiceNumber").value =
            nextNumber($("type").value);
    }

    render();
});

// PRODUCT ITEMS

function addItem(data = {}) {
    const item = document.createElement("div");

    item.className = "item";

    item.innerHTML = `
        <label>Product Description</label>
        <input class="description"
               placeholder="Product name">

        <div class="field-grid">
            <div>
                <label>Quantity</label>
                <input class="qty" type="number"
                       min="1" step="1">
            </div>

            <div>
                <label>Unit Price (PHP)</label>
                <input class="price" type="number"
                       min="0" step="0.01">
            </div>
        </div>

        <button class="danger">Remove Product</button>
    `;

    item.querySelector(".description").value =
        data.description || "";

    item.querySelector(".qty").value =
        data.qty ?? 1;

    item.querySelector(".price").value =
        data.price ?? 0;

    item.querySelector("button").onclick = () => {
        item.remove();
        render();
    };

    $("items").appendChild(item);

    render();
}

function getItems() {
    return [...document.querySelectorAll(".item")]
        .map(item => {
            const description =
                item.querySelector(".description").value.trim();

            const qty = Math.max(
                1,
                Math.floor(num(item.querySelector(".qty").value))
            );

            const price = round(
                num(item.querySelector(".price").value)
            );

            return {
                description,
                qty,
                price,
                amount: round(qty * price)
            };
        });
}

// CALCULATIONS

function calculate() {
    const items = getItems();

    const subtotal = round(
        items.reduce((sum, item) => sum + item.amount, 0)
    );

    const discount = round(
        Math.min(subtotal, num($("discount").value))
    );

    const shipping = round(num($("shipping").value));

    const total = round(subtotal - discount + shipping);

    const paid = round(
        Math.min(total, num($("paid").value))
    );

    const balance = round(total - paid);

    const status = total === 0
        ? "No Balance"
        : balance === 0
            ? "Paid"
            : paid > 0
                ? "Partially Paid"
                : "Unpaid";

    $("subtotal").textContent = money(subtotal);
    $("discountTotal").textContent = money(discount);
    $("shippingTotal").textContent = money(shipping);
    $("total").textContent = money(total);
    $("paidTotal").textContent = money(paid);
    $("balance").textContent = money(balance);

    $("paymentStatus").textContent = status;

    $("paymentStatus").className =
        "status " + (
            status === "Paid" ? "paid" :
            status === "Partially Paid" ? "partial" : ""
        );

    return {
        items,
        subtotal,
        discount,
        shipping,
        total,
        paid,
        balance,
        status
    };
}

function markPaid() {
    $("paid").value = calculate().total;
    $("terms").value = "Fully Paid";
    render();
}

// CANVAS DRAWING UTILITIES

function roundedRect(x, y, w, h, radius, color) {
    const r = Math.min(radius, w / 2, h / 2);

    ctx.beginPath();

    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(
        x + w, y + h, x + w - r, y + h
    );
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);

    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
}

function drawText(value, x, y, size = 25, options = {}) {
    ctx.font =
        `${options.bold ? "bold " : ""}${size}px ${options.font || "Arial"}`;

    ctx.fillStyle = options.color || COLORS.text;
    ctx.textAlign = options.align || "left";
    ctx.textBaseline = "top";

    if (options.maxWidth) {
        ctx.fillText(
            String(value), x, y, options.maxWidth
        );
    } else {
        ctx.fillText(String(value), x, y);
    }
}

function wrap(value, width, size = 25) {
    ctx.font = `${size}px Arial`;

    const lines = [];

    String(value || "").split("\n").forEach(paragraph => {
        let line = "";

        paragraph.split(/\s+/).forEach(word => {
            const test = line ? line + " " + word : word;

            if (ctx.measureText(test).width > width && line) {
                lines.push(line);
                line = word;
            } else {
                line = test;
            }

            while (ctx.measureText(line).width > width) {
                let cut = 1;

                while (
                    cut < line.length &&
                    ctx.measureText(
                        line.slice(0, cut + 1)
                    ).width <= width
                ) {
                    cut++;
                }

                lines.push(line.slice(0, cut));
                line = line.slice(cut);
            }
        });

        lines.push(line);
    });

    return lines;
}

function paragraph(value, x, y, width, size = 25, color = COLORS.text) {
    const lines = wrap(value, width, size);

    lines.forEach((line, i) => {
        drawText(
            line,
            x,
            y + i * (size + 10),
            size,
            { color }
        );
    });

    return y + lines.length * (size + 10);
}

function line(x1, y1, x2, y2) {
    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
}

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value + "T00:00:00");

    return Number.isNaN(date.getTime())
        ? "—"
        : date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric"
        });
}

// FLEUR BLUSH RECEIPT DESIGN

function render() {
    const data = calculate();

    const W = 1200;
    const M = 60;
    const R = W - M;

    const isReceipt = $("type").value === "RCT";

    const business = editingId
        ? records.find(r => r.id === editingId)?.businessSettings
            || settings
        : settings;

    const rows = data.items.map(item =>
        Math.max(
            76,
            wrap(item.description || "Product", 420, 27)
                .length * 37 + 32
        )
    );

    const paymentInfo = [
        business.paymentMethod || "Payment details",
        business.accountName || "",
        business.accountNumber || ""
    ].filter(Boolean).join("\n");

    const customerHeight =
        wrap($("customer").value, 510, 28).length * 38;

    const orderHeight =
        wrap("Order ID: " + ($("orderId").value || "—"), 510, 23)
            .length * 33;

    const businessInfo = [
        business.address,
        business.contact
    ].filter(Boolean).join("\n");

    const businessHeight = businessInfo
        ? wrap(businessInfo, 560, 22).length * 32 + 15
        : 0;

    const balanceY = 245 + businessHeight;
    const customerY = balanceY + 225;

    const tableY = customerY + Math.max(
        165,
        customerHeight + orderHeight + 70
    );

    const noteHeight =
        wrap($("notes").value, 1080, 24).length * 34;

    const paymentHeight =
        wrap(paymentInfo, 450, 24).length * 34;

    const H =
        tableY +
        75 +
        rows.reduce((sum, height) => sum + height, 0) +
        Math.max(365, paymentHeight + 100) +
        noteHeight + 270;

    canvas.width = W;
    canvas.height = H;

    // White background

    ctx.fillStyle = COLORS.white;
    ctx.fillRect(0, 0, W, H);

    // Decorative header

    ctx.fillStyle = COLORS.light;
    ctx.beginPath();
    ctx.arc(1130, 30, 170, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.blush;
    ctx.beginPath();
    ctx.arc(1200, 0, 100, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.pink;
    ctx.fillRect(0, 0, W, 20);

    // Fixed original logo

    if (logo.complete && logo.naturalWidth) {
        const scale = Math.min(
            510 / logo.width,
            180 / logo.height
        );

        ctx.drawImage(
            logo,
            M,
            45,
            logo.width * scale,
            logo.height * scale
        );
    } else {
        drawText("Fleur Blush", M, 75, 65, {
            bold: true,
            color: COLORS.primary
        });
    }

    drawText(
        isReceipt ? "PAYMENT RECEIPT" : "INVOICE",
        R, 70, 33,
        {
            bold: true,
            align: "right",
            color: COLORS.primary,
            maxWidth: 490
        }
    );

    drawText(
        $("invoiceNumber").value,
        R, 118, 25,
        {
            align: "right",
            color: COLORS.muted
        }
    );

    if (businessInfo) {
        paragraph(
            businessInfo,
            M, 225, 560, 22,
            COLORS.muted
        );
    }

    // Balance highlight card

    roundedRect(
        M, balanceY, 1080, 175, 32, COLORS.light
    );

    drawText(
        isReceipt ? "AMOUNT RECEIVED" : "BALANCE DUE",
        95, balanceY + 30, 24,
        {
            bold: true,
            color: COLORS.primary
        }
    );

    drawText(
        money(isReceipt ? data.paid : data.balance),
        95, balanceY + 75, 64,
        {
            bold: true,
            color: COLORS.primary,
            maxWidth: 700
        }
    );

    const statusColor =
        data.status === "Paid" ? "#E5F6EC" :
        data.status === "Partially Paid" ? "#FFF0D9" :
        COLORS.blush;

    const statusText =
        data.status === "Paid" ? "#197344" :
        data.status === "Partially Paid" ? "#A46615" :
        COLORS.primary;

    roundedRect(
        810, balanceY + 60,
        295, 60, 30, statusColor
    );

    drawText(
        data.status.toUpperCase(),
        957, balanceY + 79, 22,
        {
            bold: true,
            align: "center",
            color: statusText,
            maxWidth: 265
        }
    );

    // Customer details

    drawText("BILLED TO", M, customerY, 23, {
        bold: true,
        color: COLORS.primary
    });

    let customerEnd = paragraph(
        $("customer").value || "Customer Name",
        M, customerY + 38, 510, 28
    );

    paragraph(
        "Order ID: " + ($("orderId").value || "—"),
        M, customerEnd + 8, 510, 23,
        COLORS.muted
    );

    const details = [
        "Date: " + formatDate($("date").value),
        "Due Date: " + formatDate($("dueDate").value),
        $("terms").value
    ];

    details.forEach((value, i) => {
        drawText(
            value,
            R, customerY + i * 38, 23,
            {
                align: "right",
                color: COLORS.muted,
                maxWidth: 510
            }
        );
    });

    // Order table

    let y = tableY;

    roundedRect(
        M, y, 1080, 64, 18, COLORS.blush
    );

    const headers = [
        ["ITEM", 85, "left"],
        ["QTY", 575, "center"],
        ["PRICE", 835, "right"],
        ["TOTAL", 1115, "right"]
    ];

    headers.forEach(([label, x, align]) => {
        drawText(label, x, y + 20, 23, {
            bold: true,
            align,
            color: COLORS.primary
        });
    });

    y += 70;

    data.items.forEach((item, i) => {
        const height = rows[i];

        paragraph(
            item.description || "Product",
            85, y + 20, 420, 27
        );

        drawText(item.qty, 575, y + 20, 26, {
            align: "center"
        });

        drawText(
            money(item.price),
            835, y + 20, 25,
            {
                align: "right",
                maxWidth: 230
            }
        );

        drawText(
            money(item.amount),
            1115, y + 20, 25,
            {
                align: "right",
                bold: true,
                maxWidth: 255
            }
        );

        y += height;

        line(M, y, R, y);
    });

    // Payment information

    y += 35;

    const summaryY = y;

    roundedRect(
        M, y, 500,
        Math.max(210, paymentHeight + 85),
        22, COLORS.light
    );

    drawText(
        "PAYMENT DETAILS",
        85, y + 25, 23,
        {
            bold: true,
            color: COLORS.primary
        }
    );

    paragraph(
        paymentInfo,
        85, y + 70, 450, 24
    );

    // Price summary

    const totals = [
        ["Subtotal", data.subtotal],
        ["Discount", data.discount],
        ["Shipping Fee", data.shipping],
        ["Amount Paid", data.paid]
    ];

    totals.forEach(([label, amount], i) => {
        drawText(label, 620, y + i * 48, 25, {
            color: COLORS.muted
        });

        drawText(
            money(amount),
            R, y + i * 48, 25,
            {
                align: "right",
                maxWidth: 265
            }
        );
    });

    y += 210;

    roundedRect(
        600, y, 540, 75, 18, COLORS.primary
    );

    drawText("Total", 625, y + 23, 28, {
        bold: true,
        color: COLORS.white
    });

    drawText(
        money(data.total),
        1115, y + 23, 30,
        {
            bold: true,
            color: COLORS.white,
            align: "right",
            maxWidth: 310
        }
    );

    drawText(
        "Remaining Balance",
        620, y + 95, 24,
        { color: COLORS.muted }
    );

    drawText(
        money(data.balance),
        R, y + 95, 25,
        {
            align: "right",
            bold: true,
            color: COLORS.primary,
            maxWidth: 250
        }
    );

    // Footer

    y = summaryY + Math.max(
        365, paymentHeight + 100
    );

    line(M, y, R, y);

    y += 40;

    drawText(
        "Thank you, beautiful!",
        W / 2, y, 46,
        {
            font: "Georgia",
            align: "center",
            color: COLORS.primary
        }
    );

    drawText(
        "Your support means so much to us.",
        W / 2, y + 65, 24,
        {
            align: "center",
            color: COLORS.muted
        }
    );

    paragraph(
        $("notes").value,
        M, y + 115, 1080, 24,
        COLORS.muted
    );

    ctx.fillStyle = COLORS.pink;
    ctx.fillRect(0, H - 22, W, 22);
}

// DOCUMENT VALIDATION

function validateDocument() {
    const data = calculate();

    if (!$("customer").value.trim()) {
        toast("Please enter the customer name.");
        return false;
    }

    if (
        !data.items.length ||
        data.items.some(item => !item.description)
    ) {
        toast("Please complete the product details.");
        return false;
    }

    if (data.total <= 0) {
        toast("The document total must be greater than zero.");
        return false;
    }

    if (num($("paid").value) > data.total) {
        toast("Amount paid cannot exceed the total.");
        return false;
    }

    if ($("type").value === "RCT" && data.paid <= 0) {
        toast("A payment receipt requires a received payment.");
        return false;
    }

    return true;
}

// SAVE DOCUMENT

function saveInvoice(notify = true) {
    if (!validateDocument()) return false;

    const calculated = calculate();

    const data = {};

    documentFields.forEach(field => {
        data[field] = $(field).value;
    });

    const previous = records.find(
        record => record.id === editingId
    );

    data.id = editingId || data.invoiceNumber;

    data.items = calculated.items;
    data.total = calculated.total;
    data.paidAmount = calculated.paid;
    data.balance = calculated.balance;
    data.status = calculated.status;

    data.businessSettings =
        previous?.businessSettings || { ...settings };

    data.updatedAt = new Date().toISOString();

    const updated = records.filter(
        record => record.id !== data.id
    );

    updated.unshift(data);

    if (!write("fb_records", updated)) return false;

    records = updated;

    if (!editingId) {
        sequences[data.type] =
            Number(data.invoiceNumber.split("-").pop()) + 1;

        write("fb_sequences", sequences);
    }

    editingId = data.id;
    editingType = data.type;

    updateDashboard();
    showHistory();

    if (notify) toast("Document saved successfully!");

    return true;
}

// PNG EXPORT

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function downloadPNG() {
    if (!saveInvoice(false)) return;

    render();

    canvas.toBlob(blob => {
        if (!blob) {
            toast("Unable to generate image.");
            return;
        }

        downloadBlob(
            blob,
            $("invoiceNumber").value + ".png"
        );

        toast("PNG generated!");
    }, "image/png");
}

async function sharePNG() {
    if (!saveInvoice(false)) return;

    render();

    const blob = await new Promise(resolve =>
        canvas.toBlob(resolve, "image/png")
    );

    if (!blob) {
        toast("Unable to generate image.");
        return;
    }

    const filename = $("invoiceNumber").value + ".png";

    const file = new File(
        [blob], filename, { type: "image/png" }
    );

    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({
                files: [file],
                title: "Fleur Blush"
            });
        } catch (error) {
            if (error.name !== "AbortError") {
                downloadBlob(blob, filename);
            }
        }
    } else {
        downloadBlob(blob, filename);
    }
}

// NEW DOCUMENT

function newInvoice(confirmNew = true) {
    if (
        confirmNew &&
        $("customer").value.trim() &&
        !confirm("Start a new document? Unsaved changes will be lost.")
    ) {
        return;
    }

    editingId = null;
    editingType = null;

    $("type").value = "INV";
    $("invoiceNumber").value = nextNumber("INV");
    $("customer").value = "";
    $("orderId").value = "";
    $("date").value = today();
    $("dueDate").value = today();
    $("terms").value = "Due on Receipt";
    $("discount").value = 0;
    $("shipping").value = 0;
    $("paid").value = 0;

    $("notes").value =
        "Please double-check your order details. " +
        "If anything needs to be corrected, kindly let us know.";

    $("items").innerHTML = "";

    addItem();

    showPage("editor");
}

// LOAD SAVED DOCUMENT

function loadInvoice(id) {
    const record = records.find(item => item.id === id);

    if (!record) return;

    editingId = record.id;
    editingType = record.type;

    documentFields.forEach(field => {
        $(field).value = record[field] ?? "";
    });

    $("items").innerHTML = "";

    record.items.forEach(addItem);

    showPage("editor");
}

// DELETE DOCUMENT

function deleteInvoice(id) {
    if (!confirm("Permanently delete this document?")) return;

    const updated = records.filter(record => record.id !== id);

    if (!write("fb_records", updated)) return;

    records = updated;

    if (editingId === id) {
        newInvoice(false);
        showPage("history");
    }

    updateDashboard();
    showHistory();

    toast("Document deleted.");
}

// TRANSACTION CARDS

function transactionCard(record, allowDelete = true) {
    const card = document.createElement("div");
    card.className = "transaction";

    const top = document.createElement("div");
    top.className = "transaction-top";

    const heading = document.createElement("strong");
    heading.textContent = record.invoiceNumber;

    const status = document.createElement("span");

    status.className = "status " + (
        record.status === "Paid" ? "paid" :
        record.status === "Partially Paid" ? "partial" : ""
    );

    status.textContent = record.status;

    top.append(heading, status);

    const customer = document.createElement("p");
    customer.textContent = record.customer;

    const date = document.createElement("p");
    date.textContent = formatDate(record.date);

    const amount = document.createElement("strong");
    amount.textContent = money(record.total);

    const actions = document.createElement("div");
    actions.className = "transaction-actions";

    const view = document.createElement("button");
    view.className = "secondary";
    view.textContent = "View / Edit";
    view.onclick = () => loadInvoice(record.id);

    actions.appendChild(view);

    if (allowDelete) {
        const remove = document.createElement("button");
        remove.className = "danger";
        remove.textContent = "Delete";
        remove.onclick = () => deleteInvoice(record.id);

        actions.appendChild(remove);
    }

    card.append(top, customer, date, amount, actions);

    return card;
}

function showHistory() {
    const list = $("historyList");

    list.innerHTML = "";

    const query = $("search").value.toLowerCase().trim();

    const filtered = records.filter(record =>
        [
            record.customer,
            record.invoiceNumber,
            record.orderId
        ].join(" ").toLowerCase().includes(query)
    );

    if (!filtered.length) {
        list.innerHTML =
            '<div class="empty">No transactions found.</div>';

        return;
    }

    filtered.forEach(record => {
        list.appendChild(transactionCard(record));
    });
}

// DASHBOARD

function updateDashboard() {
    // Use invoices only to avoid counting their
    // associated payment receipts twice.

    const invoices = records.filter(
        record => record.type === "INV"
    );

    const sales = invoices.reduce(
        (sum, record) => sum + num(record.paidAmount),
        0
    );

    const outstanding = invoices.reduce(
        (sum, record) => sum + num(record.balance),
        0
    );

    const paid = invoices.filter(
        record => record.status === "Paid"
    ).length;

    $("salesTotal").textContent = money(sales);

    $("unpaidTotal").textContent = money(outstanding);

    $("paidCount").textContent = paid;

    $("invoiceCount").textContent =
        records.length + " saved documents";

    $("recent").innerHTML = "";

    if (!records.length) {
        $("recent").innerHTML =
            '<div class="empty">No transactions yet.</div>';
    }

    records.slice(0, 5).forEach(record => {
        $("recent").appendChild(
            transactionCard(record, false)
        );
    });
}

// BACKUP AND RESTORE

function exportBackup() {
    const backup = {
        application: "FleurBlush",
        version: 1,
        records,
        settings,
        sequences
    };

    const blob = new Blob(
        [JSON.stringify(backup, null, 2)],
        { type: "application/json" }
    );

    downloadBlob(
        blob,
        `FleurBlush-Backup-${today()}.json`
    );

    toast("Backup exported.");
}

$("backupFile").addEventListener("change", async event => {
    const file = event.target.files[0];

    if (!file) return;

    try {
        const backup = JSON.parse(await file.text());

        const valid =
            backup.application === "FleurBlush" &&
            backup.version === 1 &&
            Array.isArray(backup.records) &&
            backup.settings &&
            typeof backup.settings === "object" &&
            backup.records.every(record =>
                typeof record.id === "string" &&
                typeof record.invoiceNumber === "string" &&
                typeof record.customer === "string" &&
                ["INV", "RCT"].includes(record.type) &&
                Array.isArray(record.items)
            );

        if (!valid) throw new Error("Invalid backup");

        if (!confirm("Replace all current records with this backup?")) {
            return;
        }

        if (!write("fb_records", backup.records)) return;
        if (!write("fb_settings", backup.settings)) return;

        write(
            "fb_sequences",
            backup.sequences || { INV: 1, RCT: 1 }
        );

        location.reload();

    } catch {
        toast("Invalid backup file.");
    } finally {
        event.target.value = "";
    }
});

// CONNECTION STATUS

function updateConnection() {
    $("connection").textContent =
        navigator.onLine ? "Online" : "Offline Mode";
}

window.addEventListener("online", updateConnection);
window.addEventListener("offline", updateConnection);

// INITIALIZATION

$("editor").addEventListener("input", render);

$("search").addEventListener("input", showHistory);

loadSettings();
newInvoice(false);
updateDashboard();
showHistory();
updateConnection();
showPage("home");

// SERVICE WORKER

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
            console.log("Fleur Blush is offline ready.");
        })
        .catch(error => {
            console.error("Offline setup failed:", error);
        });
}