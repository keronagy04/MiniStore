#include "httplib.h"

#include <cstdlib>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

using namespace std;

int getServerPort()
{
    const char* value = getenv("PORT");

    if (value == nullptr)
        return 8080;

    try {
        return stoi(value);
    }
    catch (...) {
        return 8080;
    }
}

// Reads the first file that exists, looking in the working directory and then
// next to the executable. Several spellings are accepted because Linux file
// names are case-sensitive ("Style.css" and "style.css" are different files).
bool loadAsset(const string& exeDir, const vector<string>& names, string& content)
{
    const vector<string> directories = { "", exeDir };

    for (const string& directory : directories) {
        for (const string& name : names) {
            ifstream file((directory + name).c_str(), ios::binary);

            if (!file)
                continue;

            content.assign(
                istreambuf_iterator<char>(file),
                istreambuf_iterator<char>()
            );

            if (!content.empty()) {
                cout << "Loaded " << directory << name << endl;
                return true;
            }
        }
    }

    cerr << "Missing or empty file: " << names.front()
         << " (deploy it next to the server executable)" << endl;
    return false;
}

void serveAsset(
    httplib::Server& server,
    const string& route,
    const string& content,
    const char* type)
{
    server.Get(route.c_str(), [&content, type](const httplib::Request&, httplib::Response& res) {
        res.set_header("Cache-Control", "no-cache");
        res.set_content(content, type);
    });
}

int main(int argc, char* argv[])
{
    const string exePath = argc > 0 ? argv[0] : "";
    const size_t slash = exePath.find_last_of("/\\");
    const string exeDir = slash == string::npos ? "" : exePath.substr(0, slash + 1);

    string html;
    string css;
    string js;

    const bool htmlOk = loadAsset(exeDir, { "index.htm", "index.html", "Index.htm" }, html);
    const bool cssOk = loadAsset(exeDir, { "Style.css", "style.css" }, css);
    const bool jsOk = loadAsset(exeDir, { "script.js", "Script.js" }, js);

    // Fail the deployment loudly instead of serving a half-working page.
    if (!htmlOk || !cssOk || !jsOk)
        return 1;

    httplib::Server server;

    server.Get("/health", [](const httplib::Request&, httplib::Response& res) {
        res.set_content(
            R"({"status":"ok","service":"ministore"})",
            "application/json"
        );
    });

    server.Get("/healthz", [](const httplib::Request&, httplib::Response& res) {
        res.set_content("OK", "text/plain");
    });

    serveAsset(server, "/", html, "text/html; charset=utf-8");
    serveAsset(server, "/index.htm", html, "text/html; charset=utf-8");
    serveAsset(server, "/style.css", css, "text/css; charset=utf-8");
    serveAsset(server, "/Style.css", css, "text/css; charset=utf-8");
    serveAsset(server, "/script.js", js, "application/javascript; charset=utf-8");

    const int port = getServerPort();

    cout << "MiniStore running on port " << port << endl;

    if (!server.listen("0.0.0.0", port)) {
        cerr << "Failed to start server" << endl;
        return 1;
    }

    return 0;
}