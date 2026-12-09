const SUPABASE_URL = "https://nddkjkevqhscpqdgfnal.supabase.co";
const SUPABASE_KEY = "sb_publishable_bFLfHEeN_u3uSyrRvNcDAg_vgzxZ59c";

const supabaseClient = window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

console.log(
    supabaseClient ? "Supabase connected" : "Supabase not loaded"
);


// PAGE INITIALISATION
document.addEventListener("DOMContentLoaded", function () {

    // MOBILE MENU
    const menuToggle = document.querySelector(".menu-toggle");
    const navLinks = document.querySelector(".nav-links");

    if (menuToggle && navLinks) {
        menuToggle.addEventListener("click", () => {
            navLinks.classList.toggle("active");
        });
    }

    // LOAD COUNTY, CONSTITUENCY AND WARD
    loadLocations();

    // MEMBERSHIP REGISTRATION
    const membershipForm = document.getElementById("membershipForm");

    if (membershipForm) {
        membershipForm.addEventListener("submit", async function (event) {
            event.preventDefault();

            if (!supabaseClient) {
                alert("Supabase is not connected.");
                return;
            }

            const message = document.getElementById("registrationMessage");
            const formData = new FormData(membershipForm);

            message.textContent = "Submitting...";

            const application = {
                fullName: formData.get("fullName"),
                phone: formData.get("phone"),
                email: formData.get("email"),
                idNumber: formData.get("idNumber"),
                county: getSelectedLocationName("county"),
                constituency: getSelectedLocationName("constituency"),
                ward: getSelectedLocationName("ward"),
                privacyConsent: formData.get("privacyConsent") === "on",
                turnstileToken: formData.get("cf-turnstile-response")
            };

            try {
                const { data, error } =
                    await supabaseClient.functions.invoke(
                        "swift-processor",
                        { body: application }
                    );

                if (error) throw error;

                message.textContent =
                    data?.message || "Application received successfully.";

                membershipForm.reset();

                // Reset location dropdowns after registration.
                const constituency =
                    document.getElementById("constituency");
                const ward = document.getElementById("ward");

                if (constituency && ward) {
                    constituency.innerHTML =
                        '<option value="">Choose Constituency</option>';
                    ward.innerHTML =
                        '<option value="">Choose Ward</option>';

                    constituency.disabled = true;
                    ward.disabled = true;
                }

            } catch (error) {
                console.error("Registration error:", error);

                try {
                    const details = await error.context.json();
                    message.textContent =
                        details.error || "Registration failed.";
                } catch {
                    message.textContent =
                        "Registration failed. Check the browser console.";
                }
            }
        });
    }


    // ADMIN LOGIN
    const adminLoginForm = document.getElementById("adminLoginForm");

    if (adminLoginForm) {
        adminLoginForm.addEventListener("submit", async function (event) {
            event.preventDefault();

            if (!supabaseClient) {
                alert("Supabase is not connected.");
                return;
            }

            const message = document.getElementById("adminMessage");
            const email = document.getElementById("adminEmail").value;
            const password = document.getElementById("adminPassword").value;

            message.textContent = "Signing in...";

            const { error } = await supabaseClient.auth.signInWithPassword({
                email,
                password
            });

            if (error) {
                console.error(error);
                message.textContent = "Login failed. Check your details.";
                return;
            }

            const { data: isAdmin, error: roleError } =
                await supabaseClient.rpc("is_tutam_admin");

            if (roleError || !isAdmin) {
                await supabaseClient.auth.signOut();
                message.textContent = "Access denied. Administrator only.";
                return;
            }

            message.textContent = "Administrator login successful!";
            document.getElementById("adminLoginSection").style.display = "none";
            document.getElementById("adminPanel").hidden = false;

            await loadApplications();
        });
    }


    // ADMIN LOGOUT
    const adminLogout = document.getElementById("adminLogout");

    if (adminLogout) {
        adminLogout.addEventListener("click", async function () {

            const { error } = await supabaseClient.auth.signOut();

            if (error) {
                alert("Could not log out.");
                console.error(error);
                return;
            }

            location.reload();
        });
    }
});


// GET THE SELECTED LOCATION NAME
function getSelectedLocationName(id) {
    const select = document.getElementById(id);

    if (!select || select.selectedIndex < 0) return "";

    return select.options[select.selectedIndex].textContent.trim();
}


// LOAD KENYA LOCATIONS
async function loadLocations() {

    const county = document.getElementById("county");
    const constituency = document.getElementById("constituency");
    const ward = document.getElementById("ward");

    if (!county || !constituency || !ward) return;

    try {
        county.disabled = true;
        constituency.disabled = true;
        ward.disabled = true;

        county.innerHTML =
            '<option value="">Loading counties...</option>';

        const response = await fetch(
            "https://api.openadmindata.org/api/v1/countries/ke.json"
        );

        if (!response.ok) {
            throw new Error("Kenya location data could not be loaded.");
        }

        const result = await response.json();

        const data = result.data || result;

        const counties = data.county || [];
        const constituencies = data.subcounty || [];
        const wards = data.ward || [];

        if (!counties.length) {
            throw new Error("No counties were returned by the location service.");
        }

        function fill(select, items, placeholder) {

            select.innerHTML = "";

            const firstOption = document.createElement("option");
            firstOption.value = "";
            firstOption.textContent = placeholder;
            select.appendChild(firstOption);

            items.forEach(item => {
                const option = document.createElement("option");

                option.value = item.id;
                option.textContent = item.name_en || item.name;

                select.appendChild(option);
            });

            select.disabled = items.length === 0;
        }

        // LOAD ALL COUNTIES
        fill(county, counties, "Choose County");

        // WHEN A COUNTY IS SELECTED
        county.onchange = function () {

            const selected = constituencies.filter(item =>
                String(item.parent_id) === String(county.value)
            );

            fill(
                constituency,
                selected,
                "Choose Constituency"
            );

            fill(ward, [], "Choose Ward");
        };

        // WHEN A CONSTITUENCY IS SELECTED
        constituency.onchange = function () {

            const selected = wards.filter(item =>
                String(item.parent_id) === String(constituency.value)
            );

            fill(ward, selected, "Choose Ward");
        };

        console.log(
            "Kenya locations loaded:",
            counties.length,
            "counties"
        );

    } catch (error) {
        console.error("Location error:", error);

        county.innerHTML =
            '<option value="">Could not load counties</option>';

        county.disabled = true;

        constituency.innerHTML =
            '<option value="">Choose Constituency</option>';

        ward.innerHTML =
            '<option value="">Choose Ward</option>';

        constituency.disabled = true;
        ward.disabled = true;
    }
}


// CHECK ADMIN ACCESS
async function verifyAdmin() {

    if (!supabaseClient) {
        alert("Supabase is not connected.");
        return false;
    }

    const { data: userData, error: userError } =
        await supabaseClient.auth.getUser();

    if (userError || !userData.user) {
        alert("Please log in first.");
        return false;
    }

    const { data: isAdmin, error } =
        await supabaseClient.rpc("is_tutam_admin");

    if (error || !isAdmin) {
        alert("Administrator access required.");
        return false;
    }

    return true;
}


// LOAD APPLICATIONS
async function loadApplications() {

    if (!supabaseClient) return;

    const list = document.getElementById("applicationsList");

    const { data: applications, error } = await supabaseClient
        .from("membership_applications")
        .select("id, full_name, phone, email, county, constituency, ward, status, created_at")
        .order("created_at", { ascending: false });

    if (error) {
        if (list) list.textContent = "Could not load applications.";
        console.error(error);
        return;
    }

    const records = applications || [];

    // APPLICATION COUNTS
    const total = document.getElementById("totalApplications");
    const pending = document.getElementById("pendingApplications");
    const approved = document.getElementById("approvedApplications");
    const rejected = document.getElementById("rejectedApplications");

    if (total) total.textContent = records.length;

    if (pending) {
        pending.textContent =
            records.filter(app => app.status === "pending").length;
    }

    if (approved) {
        approved.textContent =
            records.filter(app => app.status === "approved").length;
    }

    if (rejected) {
        rejected.textContent =
            records.filter(app => app.status === "rejected").length;
    }


    // LOCATION STATISTICS
    const counties = new Map();
    const constituencies = new Map();
    const wards = new Map();

    records.forEach(app => {

        counties.set(
            app.county,
            (counties.get(app.county) || 0) + 1
        );

        const constituencyKey =
            `${app.county} - ${app.constituency}`;

        constituencies.set(
            constituencyKey,
            (constituencies.get(constituencyKey) || 0) + 1
        );

        const wardKey =
            `${app.county} - ${app.constituency} - ${app.ward}`;

        wards.set(
            wardKey,
            (wards.get(wardKey) || 0) + 1
        );
    });

    const countyCount = document.getElementById("countyCount");
    const constituencyCount =
        document.getElementById("constituencyCount");
    const wardCount = document.getElementById("wardCount");

    if (countyCount) countyCount.textContent = counties.size;
    if (constituencyCount) {
        constituencyCount.textContent = constituencies.size;
    }
    if (wardCount) wardCount.textContent = wards.size;


    // LOCATION STATISTICS DISPLAY
    const locationList =
        document.getElementById("locationStatistics");

    if (locationList) {

        locationList.innerHTML = "";

        function showLocationGroup(title, data) {

            const section = document.createElement("div");
            const heading = document.createElement("h3");

            heading.textContent = title;
            section.appendChild(heading);

            data.forEach((count, name) => {
                const item = document.createElement("p");
                item.textContent = `${name}: ${count} members`;
                section.appendChild(item);
            });

            locationList.appendChild(section);
        }

        showLocationGroup("Members by County", counties);
        showLocationGroup("Members by Constituency", constituencies);
        showLocationGroup("Members by Ward", wards);
    }


    // COUNTY BREAKDOWN
    const countyBreakdown =
        document.getElementById("countyBreakdown");

    if (countyBreakdown) {

        countyBreakdown.innerHTML = "";

        counties.forEach((count, countyName) => {

            const countyCard = document.createElement("div");
            const countyHeading = document.createElement("h3");

            countyHeading.textContent =
                `${countyName} (${count} members)`;

            countyCard.appendChild(countyHeading);

            const countyApplications = records.filter(
                app => app.county === countyName
            );

            const constituencyGroups = new Map();

            countyApplications.forEach(app => {

                if (!constituencyGroups.has(app.constituency)) {
                    constituencyGroups.set(app.constituency, []);
                }

                constituencyGroups.get(app.constituency).push(app);
            });

            constituencyGroups.forEach((members, constituencyName) => {

                const heading = document.createElement("p");

                heading.textContent =
                    `${constituencyName}: ${members.length} members`;

                countyCard.appendChild(heading);

                const wardGroups = new Map();

                members.forEach(member => {
                    wardGroups.set(
                        member.ward,
                        (wardGroups.get(member.ward) || 0) + 1
                    );
                });

                wardGroups.forEach((wardCount, wardName) => {

                    const wardItem = document.createElement("p");

                    wardItem.textContent =
                        `${wardName}: ${wardCount} members`;

                    countyCard.appendChild(wardItem);
                });
            });

            countyBreakdown.appendChild(countyCard);
        });
    }


    // SEARCH AND FILTERS
    const memberSearch = document.getElementById("memberSearch");
    const statusFilter = document.getElementById("statusFilter");
    const startDateFilter = document.getElementById("startDate");
    const endDateFilter = document.getElementById("endDate");

    function displayApplications(searchText = "") {

        if (!list) return;

        list.innerHTML = "";

        const filteredApplications = records.filter(app => {

            const searchableText = [
                app.full_name,
                app.county,
                app.constituency,
                app.ward,
                app.phone
            ].join(" ").toLowerCase();

            const matchesSearch = searchableText.includes(
                searchText.toLowerCase()
            );

            const selectedStatus =
                statusFilter ? statusFilter.value : "all";

            const matchesStatus =
                selectedStatus === "all" ||
                app.status === selectedStatus;

            const startDate =
                startDateFilter ? startDateFilter.value : "";

            const endDate =
                endDateFilter ? endDateFilter.value : "";

            const applicationDate = new Date(app.created_at);

            const localDate = [
                applicationDate.getFullYear(),
                String(applicationDate.getMonth() + 1).padStart(2, "0"),
                String(applicationDate.getDate()).padStart(2, "0")
            ].join("-");

            const matchesStartDate =
                !startDate || localDate >= startDate;

            const matchesEndDate =
                !endDate || localDate <= endDate;

            return matchesSearch &&
                matchesStatus &&
                matchesStartDate &&
                matchesEndDate;
        });

        if (filteredApplications.length === 0) {
            list.textContent = "No matching applications found.";
            return;
        }

        filteredApplications.forEach(application => {

            const card = document.createElement("div");
            const details = document.createElement("p");

            details.textContent =
                `${application.full_name} | ${application.phone} | ${application.county} | ${application.constituency} | ${application.ward} | ${application.status}`;

            card.appendChild(details);

            if (application.status === "pending") {

                const selectLabel = document.createElement("label");
                const selectBox = document.createElement("input");

                selectBox.type = "checkbox";
                selectBox.className = "pending-application-checkbox";
                selectBox.value = application.id;

                selectLabel.appendChild(selectBox);
                selectLabel.appendChild(
                    document.createTextNode(" Select application")
                );

                card.appendChild(selectLabel);

                const approveButton = document.createElement("button");
                approveButton.textContent = "Approve";

                approveButton.onclick = () =>
                    updateApplication(application.id, "approved");

                const rejectButton = document.createElement("button");
                rejectButton.textContent = "Reject";

                rejectButton.onclick = () =>
                    updateApplication(application.id, "rejected");

                card.appendChild(approveButton);
                card.appendChild(rejectButton);
            }

            list.appendChild(card);
        });
    }

    displayApplications();

    if (memberSearch) {
        memberSearch.oninput = function () {
            displayApplications(this.value.trim());
        };
    }

    if (statusFilter) {
        statusFilter.onchange = function () {
            displayApplications(
                memberSearch ? memberSearch.value.trim() : ""
            );
        };
    }

    if (startDateFilter) {
        startDateFilter.onchange = function () {
            displayApplications(
                memberSearch ? memberSearch.value.trim() : ""
            );
        };
    }

    if (endDateFilter) {
        endDateFilter.onchange = function () {
            displayApplications(
                memberSearch ? memberSearch.value.trim() : ""
            );
        };
    }


    // SELECT ALL DISPLAYED PENDING APPLICATIONS
    const selectAllPending =
        document.getElementById("selectAllPending");

    if (selectAllPending) {

        selectAllPending.checked = false;

        selectAllPending.onchange = function () {

            document.querySelectorAll(
                ".pending-application-checkbox"
            ).forEach(box => {
                box.checked = selectAllPending.checked;
            });
        };
    }


    // BULK ACTION MESSAGE
    const bulkMessage =
        document.getElementById("bulkActionMessage");


    // APPROVE SELECTED APPLICATIONS
    const approveSelected =
        document.getElementById("approveSelected");

    if (approveSelected) {

        approveSelected.onclick = async function () {

            const selectedIds = Array.from(
                document.querySelectorAll(
                    ".pending-application-checkbox:checked"
                )
            ).map(box => box.value);

            if (selectedIds.length === 0) {
                alert("Please select at least one pending application.");
                return;
            }

            if (!confirm(
    `Approve ${selectedIds.length} selected applications?`
)) {
    return;
}

const { error } = await supabaseClient
    .from("membership_applications")
    .update({ status: "approved" })
    .in("id", selectedIds)
    .eq("status", "pending");

if (error) {
    console.error(error);
    bulkMessage.textContent = "Could not approve selected applications.";
    return;
}

bulkMessage.textContent = "Selected applications approved successfully.";
await loadApplications();
};
}


// APPROVE ALL PENDING APPLICATIONS
const approveAllPending =
    document.getElementById("approveAllPending");

if (approveAllPending) {
    approveAllPending.onclick = async function () {

        if (!await verifyAdmin()) return;

        if (!confirm("Approve all pending applications?")) return;

        const { error } = await supabaseClient
            .from("membership_applications")
            .update({ status: "approved" })
            .eq("status", "pending");

        if (error) {
            console.error(error);
            bulkMessage.textContent = "Could not approve all applications.";
            return;
        }

        bulkMessage.textContent = "All pending applications approved.";
        await loadApplications();
    };
}


// DELETE REJECTED APPLICATIONS
const deleteRejected =
    document.getElementById("deleteRejected");

if (deleteRejected) {
    deleteRejected.onclick = async function () {

        if (!await verifyAdmin()) return;

        if (!confirm(
            "Permanently delete all rejected applications? This cannot be undone."
        )) return;

        const { error } = await supabaseClient
            .from("membership_applications")
            .delete()
            .eq("status", "rejected");

        if (error) {
            console.error(error);
            bulkMessage.textContent = "Could not delete rejected applications.";
            return;
        }

        bulkMessage.textContent = "Rejected applications deleted.";
        await loadApplications();
    };
}
}


// UPDATE ONE APPLICATION
async function updateApplication(id, newStatus) {

    if (!await verifyAdmin()) return;

    const { error } = await supabaseClient
        .from("membership_applications")
        .update({ status: newStatus })
        .eq("id", id)
        .eq("status", "pending");

    if (error) {
        console.error(error);
        alert("Could not update application.");
        return;
    }

    alert("Application updated successfully.");
    await loadApplications();
}