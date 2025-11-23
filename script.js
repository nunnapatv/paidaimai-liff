let map;
let directionsService; //ใช้คำนวณเส้นทาง
let directionsRenderer; //ใช้แสดงเส้นทางบนแผนที่
let AIObstacles = []; // เก็บผลจาก analyzeRouteSafety สำหรับใช้แสดงภาพ
let currentMarkers = [];

// 🌐 แผนที่และการค้นหาเส้นทาง

// ==== LIFF INIT (เตรียมไว้ก่อน ยังไม่ต้องใช้จริงก็ได้) ==== //
async function initLiff() {
  try {
    await liff.init({ liffId: "YOUR_LIFF_ID" }); // เดี๋ยว Step หลังค่อยเปลี่ยนเป็นของจริง

    if (liff.isInClient()) {
      const profile = await liff.getProfile();
      const infoDiv = document.getElementById("user-info");
      if (infoDiv) {
        infoDiv.textContent = `สวัสดี, ${profile.displayName}`;
      }
    }
  } catch (err) {
    console.error("LIFF init error:", err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initLiff();
});


function initMap() {
  map = new google.maps.Map(document.getElementById("map"), { 
    zoom: 14, //สร้างแผนที่ใหม่บน <div id="map">
    center: { lat: 13.7563, lng: 100.5018 },
  });

  directionsService = new google.maps.DirectionsService(); // เตรียม DirectionsService สำหรับขอเส้นทาง
  directionsRenderer = new google.maps.DirectionsRenderer(); //เตรียม DirectionsRenderer เพื่อแสดงเส้นทางบนแผนที่
  directionsRenderer.setMap(map);

  const originInput = document.getElementById("origin"); // ดึง <input> สำหรับกรอกต้นทาง/ปลายทาง
  const destinationInput = document.getElementById("destination");

  const originAutocomplete = new google.maps.places.Autocomplete(originInput); // ช่วยเติมชื่อสถานที่อัตโนมัติจาก Google
  const destinationAutocomplete = new google.maps.places.Autocomplete(destinationInput);

}

window.initMap = initMap; //ห้ GMaps เรียก initMap() เมื่อโหลดเสร็จผ่าน callback ใน <script> URL

async function calculateRoute() {
  const origin = document.getElementById("origin").value; //อ่านต้นทางและปลายทางจาก input
  const destination = document.getElementById("destination").value;

  currentMarkers.forEach(marker => marker.setMap(null)); //ลบหมุดเก่าออกจากแผนที่
  currentMarkers = [];


  directionsRenderer.setOptions({ suppressMarkers: true }); // ไม่ใช้หมุดอัตโนมัติของ Gg → จะใช้หมุด custom แทน

  directionsService.route( //ขอเส้นทางเดินเท้าจาก Google
    {
      origin: origin,
      destination: destination,
      travelMode: google.maps.TravelMode.WALKING,
    },
    async (response, status) => {
      if (status === "OK") { //แสดงว่าได้เส้นทาง
        directionsRenderer.setDirections(response); //แสดงเส้นทางบนแผนที่

        // ล้างผลวิเคราะห์เดิม
        const analysisBox = document.getElementById("analysis");
        analysisBox.innerHTML = "";
        // ล้างความคิดเห็นเก่า
        const feedbackList = document.getElementById("feedback-list");
        feedbackList.innerHTML = "";

        // ✅ ใส่เวลาประมาณ
        const duration = response.routes[0].legs[0].duration.text;
        analysisBox.innerHTML += `<strong>เวลาประมาณ:</strong> ${duration}`;

        // ✅ เพิ่มหมุดสีน้ำเงิน
        const startLocation = response.routes[0].legs[0].start_location;
        const endLocation = response.routes[0].legs[0].end_location;

        const markerA = new google.maps.Marker({
          position: startLocation,
          map,
          title: "ต้นทาง (A)",
          icon: {
            url: "http://maps.google.com/mapfiles/ms/icons/blue.png", // หมุดพื้นสีน้ำเงิน
            labelOrigin: new google.maps.Point(16, 10)
        },
        label: {
          text: "A",
          color: "black",
          fontSize: "14px",
          fontWeight: "bold"
        }
      });
      currentMarkers.push(markerA);

        const markerB = new google.maps.Marker({
          position: endLocation,
          map,
          title: "ปลายทาง (B)",
          icon: {
            url: "http://maps.google.com/mapfiles/ms/icons/blue.png",
            labelOrigin: new google.maps.Point(16, 10)
          },
          label: {
            text: "B",
            color: "black",
            fontSize: "14px",
            fontWeight: "bold"
          }
        });
        currentMarkers.push(markerB);

        loadFeedbacks(); //// ดึงความคิดเห็นเก่า
        await analyzeRouteSafety(response.routes[0]); //// วิเคราะห์ภาพด้วย Flask AI
        analyzeRoute(response.routes[0]); //// วิเคราะห์ด้วย Claude AI

      } else {
        alert("ไม่สามารถค้นหาเส้นทางได้: " + status);
      }
    }
  );
}

// 🧠 วิเคราะห์ Claude

function analyzeRoute(route) {  // ai วิเคราะห์
  const prompt = createPromptFromRoute(route); // สร้างข้อความ prompt จากเส้นทางที่ได้

  fetch("http://localhost:3000/analyze", {
    method: "POST", //เรียก POST /analyze ไปยัง server.js (Claude API)
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt }), //ส่ง prompt เป็น JSON ไปให้ Claude วิเคราะห์
  })
    .then((res) => res.json()) //รอผลลัพธ์ที่ได้จาก Claude แล้วแสดงบนหน้าเว็บใน <div id="analysis">
    .then((data) => {
      const analysisBox = document.getElementById("analysis");
      analysisBox.innerHTML += `<br><strong>AI วิเคราะห์:</strong> ${data.message}`;
    })
    .catch((err) => {
      console.error("AI วิเคราะห์ไม่สำเร็จ:", err);
      const analysisBox = document.getElementById("analysis");
      analysisBox.innerHTML += "<br><strong>AI วิเคราะห์:</strong> ไม่สามารถวิเคราะห์ได้ในขณะนี้.";
    });
}

function createPromptFromRoute(route) {
  //ดึงข้อมูลสรุปชื่อเส้นทาง, ระยะทาง, เวลาจาก Google Maps
  const summary = route.summary || "ไม่มีชื่อเส้นทาง";
  const distance = route.legs[0].distance.text;
  const duration = route.legs[0].duration.text;
  //นำผลวิเคราะห์จาก Flask (หมุดสีส้ม) มานคำนวนรวม
  const relevantDangerZones = AIObstacles;
  const count = relevantDangerZones.length;

  const dangerText = count > 0
    ? relevantDangerZones.map((z, i) =>
        `${i + 1}. พิกัด: (${z.lat.toFixed(5)}, ${z.lng.toFixed(5)})${z.image ? `\nรูปภาพ: ${z.image}` : ""}`
      ).join("\n") //เขียนรายละเอียดของอุปสรรคแบบรายการ
    : "ไม่มีอุปสรรคที่ตรวจพบโดยระบบ AI";

    //ส่งกลับเป็นข้อความ Prompt ให้ Claude วิเคราะห์
  return `
คุณคือผู้เชี่ยวชาญด้านความปลอดภัยสำหรับผู้ใช้รถเข็น

เส้นทาง "${summary}" ระยะทาง ${distance} ใช้เวลาประมาณ ${duration}
ระบบ AI ตรวจพบอุปสรรคทั้งหมด ${count} จุด ตามรายละเอียดด้านล่างนี้:
${dangerText}

โปรดวิเคราะห์ว่าเส้นทางนี้เหมาะสมกับผู้ใช้รถเข็นหรือไม่ โดยยึดตามข้อมูลด้านบนเท่านั้น
พิจารณาจำนวนและตำแหน่งของอุปสรรคว่าอยู่ช่วงต้น กลาง หรือปลายทาง
หมายเหตุ: ห้ามคาดเดาข้อมูลที่นอกเหนือจากที่กำหนด และเขียนสรุปสั้นๆ
`;
}

// 🤖 วิเคราะห์ภาพด้วย Flask

async function analyzeRouteSafety(route) {
  // สร้างจุดสำคัญบนเส้นทางที่ต้องเอาภาพไปวิเคราะห์ AI
  const legs = route.legs[0].steps;
  const checkPoints = legs.map(step => ({
    lat: step.start_location.lat(),
    lng: step.start_location.lng()
  }));
  checkPoints.push({
    lat: legs[legs.length - 1].end_location.lat(),
    lng: legs[legs.length - 1].end_location.lng()
  });

  //บันทึกพิกัด A และ B ไว้กรองไม่ให้ส่งรูปซ้ำ
  const startLat = route.legs[0].start_location.lat();
  const startLng = route.legs[0].start_location.lng();
  const endLat = route.legs[0].end_location.lat();
  const endLng = route.legs[0].end_location.lng();

  // ลบหมุด AI อันเก่าออกจากแผนที่
  AIObstacles.forEach(ob => {
  if (ob.marker) ob.marker.setMap(null);
  });
  AIObstacles = [];

  //ข้ามจุดที่อยู่ใกล้ A และ B เพื่อประหยัดเวลา
  const results = await Promise.all(checkPoints.map(async (point) => {
    const isStart = isNearby(point, { lat: startLat, lng: startLng }, 5);
    const isEnd = isNearby(point, { lat: endLat, lng: endLng }, 5);
    if (isStart || isEnd) return null;

    // ส่งภาพแต่ละจุดให้ Flask ทำนาย
    const result = await analyzeStreetViewImage(point.lat, point.lng);
    console.log("ผลวิเคราะห์ภาพจาก AI:", result);
    return { point, result };
  }));

  // ตรวจสอบผลลัพธ์ เพื่อตัดสินใจเพิ่ม marker และเก็บไว้ใน AIObstacles
  for (const entry of results) {
    if (!entry || entry.result.result !== "obstacle") continue;

      const { point } = entry;
      const imageUrl = fetchStreetViewImage(point.lat, point.lng);

      const marker = new google.maps.Marker({ // วางหมุดสีส้ม
      position: { lat: point.lat, lng: point.lng },
      map,
      icon: "http://maps.google.com/mapfiles/ms/icons/orange-dot.png",
      title: "พบอุปสรรคจาก AI",
      });

      marker.addListener("click", () => { //คลิกหมุดแล้วเปิด Street View จริง
      const streetViewUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${point.lat},${point.lng}`;
      window.open(streetViewUrl, "_blank");
      });

       AIObstacles.push({ //เก็บหมุดไว้ใน AIObstacles 
        lat: point.lat,
        lng: point.lng,
        image: imageUrl,
        marker: marker
      });
    }

  console.log("จบการวิเคราะห์ทั้งหมด, AIObstacles:", AIObstacles);
  showAIObstacleImages(); //เรียกแสดงภาพต่อ
}

function fetchStreetViewImage(lat, lng) {
  const apiKey = "AIzaSyCkfH36HX5p8SoBjsLr-EeD4nu6BCSLurE"; // Google API Key
  const url = `https://maps.googleapis.com/maps/api/streetview?size=400x400&location=${lat},${lng}&fov=80&heading=70&pitch=0&key=${apiKey}`; // สร้าง URL เพื่อดึงภาพจาก Google Street View
  return url;
}

async function analyzeStreetViewImage(lat, lng) { 
  const imgUrl = fetchStreetViewImage(lat, lng); //เรียกฟังก์ชัน fetchStreetViewImage() เพื่อสร้างลิงก์ภาพจาก Google Street View
  const response = await fetch(imgUrl); // โหลดภาพจากลิงก์นั้น
  const blob = await response.blob(); // แปลง response เป็นไฟล์แบบ blob 

  // แปลง blob เป็น base64
  const base64 = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });

  // ตรวจสอบ base64 string
  console.log("Base64 string length:", base64.length);
  // หรือถ้าจะดูแค่ตัวอย่างก็
  console.log("Base64 sample:", base64.slice(0, 100) + "...");

  //ส่งภาพ base64 ให้ Flask วิเคราะห์
  const res = await fetch("http://localhost:5000/predict", { // เรียก API /predict ที่ Flask เปิดไว้
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: base64 }),
  }); // ฝั่ง Flask จะเอาภาพนี้ไปผ่านโมเดล AI (Keras/TensorFlow)

  const result = await res.json();
  console.log("AI response:", result);
  return result;
}

// 📍 แสดงอุปสรรค

function showAIObstacleImages() {
  console.log("showAIObstacleImages called, AIObstacles:", AIObstacles);
  const gallery = document.getElementById("image-gallery"); //ดึง <div> สำหรับแสดงภาพ (#image-gallery)
  const section = document.getElementById("obstacle-images");
  gallery.innerHTML = ""; //ล้างภาพทั้งหมดก่อนแสดงใหม่

  if (AIObstacles.length === 0) { //ถ้าไม่มีภาพเลย → ซ่อนไว้ และใส่ข้อความว่า "ไม่พบอุปสรรค"
    gallery.innerHTML = "<p>ไม่พบภาพอุปสรรคจาก AI</p>";
    section.style.display = "none";
    return;
  }

  section.style.display = "block"; // ถ้าไม่มีอุปสรรค → ซ่อนไว้ ถ้ามี → แสดงกล่องรูปภาพด้านล่างแผนที่

  AIObstacles.forEach((obstacle, i) => { // วาดภาพอุปสรรคทั้งหมดใน <div id="image-gallery">
    console.log(`Obstacle ${i + 1} image URL:`, obstacle.image);
    const container = document.createElement("div");
    container.classList.add("obstacle-item");

    const link = document.createElement("a");
    link.href = obstacle.image;
    link.target = "_blank";
    link.rel = "noopener";

    const img = document.createElement("img");
    img.src = obstacle.image;
    img.alt = `อุปสรรค ${i + 1}`;
    img.classList.add("obstacle-image");

    link.appendChild(img);

    const description = document.createElement("div");
    description.classList.add("obstacle-description");
    description.innerText = `อุปสรรค ${i + 1}`;

    container.appendChild(link);
    container.appendChild(description);
    gallery.appendChild(container);
  });
}

// 💬 ความคิดเห็นจากผู้ใช้ (AWS)

async function loadFeedbacks() {
  const list = document.getElementById("feedback-list"); // ดึง <div> ที่จะแสดงคอมเมนต์
  list.innerHTML = "<h3>ความคิดเห็นล่าสุด:</h3>";

  const origin = document.getElementById("origin").value; // อ่านต้นทาง/ปลายทางที่ผู้ใช้เลือกไว้
  const destination = document.getElementById("destination").value;

  try {
    const res = await fetch(`https://wzwgyzb6y0.execute-api.us-east-1.amazonaws.com/feedback?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`); 
    const data = await res.json(); // เรียก Lambda API แบบ GET, ส่ง origin และ destination ไปให้ , รอผลลัพธ์กลับเป็น array

    if (Array.isArray(data)) { // ถ้าได้ array จริง → แสดงทุกคอมเมนต์
      data.forEach((item) => {
        const stars = "⭐".repeat(item.rating);
        list.innerHTML += `<p>${stars}<br>${item.comment}</p><hr>`;
      });
    } else {
      list.innerHTML += "<p>ไม่มีความคิดเห็น</p>";
      console.warn("ข้อมูลที่ได้ไม่ใช่ array:", data);
    }
  } catch (err) {
    console.error("โหลดความคิดเห็นไม่สำเร็จ:", err);
    list.innerHTML += "<p>❌ ไม่สามารถโหลดความคิดเห็นได้</p>";
  }
}

// 💬 ส่งความคิดเห็น

document.getElementById("feedbackForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  //อ่านค่าทั้งหมดจากฟอร์ม (ดาว, คอมเมนต์, จุดเริ่ม–จุดจบ)
  const rating = parseInt(document.getElementById("rating").value);
  const comment = document.getElementById("comment").value;
  const origin = document.getElementById("origin").value;
  const destination = document.getElementById("destination").value;

  try { // ส่ง POST ไปยัง Lambda API เพื่อบันทึกลง DynamoDB
    const res = await fetch("https://wzwgyzb6y0.execute-api.us-east-1.amazonaws.com/feedback", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ rating, comment, origin, destination })
    });

    const data = await res.json();
    alert("✅ ส่งความคิดเห็นเรียบร้อย");
    document.getElementById("feedbackForm").reset();

    const stars = "⭐".repeat(rating);
    const newFeedbackHTML = `<p>${stars}<br>${comment}</p><hr>`;
    const list = document.getElementById("feedback-list");

    // สร้าง div ชั่วคราวเพื่อเก็บ HTML เดิม แล้วเพิ่มคอมเมนต์ใหม่ไว้ "หลัง h3"
    const temp = document.createElement("div");
    temp.innerHTML = list.innerHTML;

    const h3 = temp.querySelector("h3");
    if (h3) {
    h3.insertAdjacentHTML("afterend", newFeedbackHTML);
    list.innerHTML = temp.innerHTML;
  } else {
    list.innerHTML += newFeedbackHTML;
  }

  } catch (err) {
    alert("❌ ส่งความคิดเห็นไม่สำเร็จ");
    console.error(err);
  }
});

// 🧰 ฟังก์ชันช่วย

function isNearby(point1, point2, maxDistanceMeters = 100) { // คำนวณ “ระยะห่าง” ระหว่าง 2 จุด
  const R = 6371000; // รัศมีโลก (เมตร)
  const toRad = deg => (deg * Math.PI) / 180;
  const dLat = toRad(point2.lat - point1.lat);
  const dLng = toRad(point2.lng - point1.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(point1.lat)) * Math.cos(toRad(point2.lat)) *
    Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c < maxDistanceMeters;
}

// ==== ส่งสรุปไป LINE (จะใช้ตอนรันใน Mini App จริง) ==== //
function buildLineSummary() {
  const origin = document.getElementById("origin").value || "-";
  const destination = document.getElementById("destination").value || "-";
  const analysisText = document.getElementById("analysis")?.innerText || "";
  const obstacleCount = AIObstacles.length;

  let summary = `ไปได้ไหม? รายงานเส้นทางจาก "${origin}" ไป "${destination}"\n`;
  summary += `พบอุปสรรคจาก AI จำนวน ${obstacleCount} จุด\n\n`;
  summary += `สรุปจาก AI:\n${analysisText.slice(0, 400)}...`;

  return summary;
}

async function sendSummaryToLine() {
  const text = buildLineSummary();

  // ถ้าเปิดผ่านเว็บปกติ ยังไม่มี LINE → แค่ alert ดูเฉยๆ
  if (!window.liff || !liff.isInClient()) {
    alert("Preview ข้อความที่จะส่งไป LINE:\n\n" + text);
    return;
  }

  try {
    await liff.sendMessages([{ type: "text", text }]);
    alert("✅ ส่งสรุปไปที่ห้องแชทแล้ว!");
  } catch (err) {
    console.error("ส่งข้อความไป LINE ไม่สำเร็จ:", err);
    alert("❌ ส่งข้อความไป LINE ไม่สำเร็จ");
  }
}















