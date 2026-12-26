"use client";
import React, { useRef } from "react";
import Script from "next/script";

export const YandexMap = () => {
  const mapRef = useRef<HTMLDivElement>(null);

  const initMap = () => {
    // @ts-expect-error Yandex Maps API is provided by the external script.
    if (typeof ymaps === "undefined" || !mapRef.current) return;

    // @ts-expect-error Yandex Maps API is provided by the external script.
    ymaps.ready(() => {
      // @ts-expect-error Yandex Maps API is provided by the external script.
      new ymaps.Map(mapRef.current, {
        center: [41.2995, 69.2401], // Tashkent center
        zoom: 12,
        controls: ["zoomControl", "fullscreenControl"],
      });

      // Apply dark theme via filters if possible or just style the container
      if (mapRef.current) {
        mapRef.current.style.filter = "invert(100%) hue-rotate(180deg) brightness(95%) contrast(90%)";
      }
    });
  };

  return (
    <>
      <Script 
        src="https://api-maps.yandex.ru/2.1/?lang=en_RU&apikey=YOUR_API_KEY_HERE" 
        onLoad={initMap}
      />
      <div ref={mapRef} className="w-full h-full grayscale-[0.2]" />
    </>
  );
};
