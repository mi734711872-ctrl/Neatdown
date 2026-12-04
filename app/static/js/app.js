const button = document.getElementById("scan");
const urlInput = document.getElementById("zipurl");
const message = document.getElementById("message");
const connection = document.getElementById("connection");
const filesize = document.getElementById("filesize");
const range = document.getElementById("range");

button.addEventListener("click", async () => {
    const url = urlInput.value.trim();

    if (!url) {
        message.textContent = "Please enter a ZIP archive URL.";
        return;
    }

    try {
        const parsed = new URL(url);

        if (parsed.protocol !== "https:" &&
            parsed.protocol !== "http:") {
            throw new Error("Only HTTP and HTTPS URLs are supported.");
        }

        message.textContent =
            "Interface ready. Remote ZIP engine will be connected in the next stage.";

        connection.textContent = "URL accepted";
        filesize.textContent = "Pending";
        range.textContent = "Pending";

    } catch (error) {
        message.textContent = error.message;
        connection.textContent = "Invalid URL";
    }
});
