import React, { useMemo, useState } from 'react';
import {
  Image as ImageIcon,
  MessageCircle,
  RefreshCw,
  ShoppingCart,
  Truck,
  X,
} from 'lucide-react';
import { DeliveryOrderStatus, HomeDeliveryOrder } from '../types';
import { fetchDeliveryOrders, updateDeliveryOrderStatus } from '../utils/persistentStorage';
import { formatWhatsAppPhoneDigits, getWhatsAppChatHref } from '../utils/whatsappShare';

interface DeliveryOrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: HomeDeliveryOrder[];
  onOrdersChange: (orders: HomeDeliveryOrder[]) => void;
  onConvertToPosSale: (order: HomeDeliveryOrder) => void;
}

const STATUS_LABELS: Record<DeliveryOrderStatus, string> = {
  pending: 'পেন্ডিং (অপেক্ষমাণ)',
  confirmed: 'নিশ্চিতকৃত',
  packing: 'প্যাকিং হচ্ছে',
  out_for_delivery: 'ডেলিভারিতে বের হয়েছে',
  delivered: 'ডেলিভারি সম্পন্ন',
  cancelled: 'বাতিল',
};

export const DeliveryOrdersModal: React.FC<DeliveryOrdersModalProps> = ({
  isOpen,
  onClose,
  orders,
  onOrdersChange,
  onConvertToPosSale,
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | DeliveryOrderStatus>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [previewPrescription, setPreviewPrescription] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    if (filterStatus === 'all') return orders;
    return orders.filter((o) => o.status === filterStatus);
  }, [orders, filterStatus]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const fresh = await fetchDeliveryOrders();
      onOrdersChange(fresh);
    } finally {
      setRefreshing(false);
    }
  };

  const handleStatusChange = async (orderId: string, status: DeliveryOrderStatus) => {
    setUpdatingId(orderId);
    try {
      const res = await updateDeliveryOrderStatus(orderId, status);
      if (res.orders.length > 0) {
        onOrdersChange(res.orders);
      }
    } finally {
      setUpdatingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#0B1F1A] border border-emerald-800/60 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl text-emerald-50 overflow-hidden my-auto">
        <div className="px-4 sm:px-6 py-4 bg-[#112620] border-b border-emerald-800/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#24CFA4]/20 border border-[#24CFA4]/40 text-[#45EBBE] flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                হোম ডেলিভারি অর্ডার কিউ (Home Delivery Orders)
              </h2>
              <p className="text-xs text-emerald-200/70">
                কাস্টমার পোর্টাল থেকে প্রাপ্ত অর্ডার ট্র্যাকিং ও ১-ক্লিকে POS বিল তৈরি
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              className="px-3 py-1.5 rounded-xl bg-[#153D32] border border-emerald-700/50 text-[#45EBBE] text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              রিফ্রেশ
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-[#0A1915] hover:bg-rose-950/60 border border-emerald-800/60 text-emerald-200 hover:text-white cursor-pointer"
              aria-label="বন্ধ করুন"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Status filter bar */}
          <div className="flex flex-wrap items-center gap-1.5 bg-[#112620] p-2 rounded-2xl border border-emerald-800/50">
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                filterStatus === 'all' ? 'bg-[#24CFA4] text-[#042A21]' : 'text-emerald-200/80 hover:text-white'
              }`}
            >
              সকল অর্ডার ({orders.length})
            </button>
            {(['pending', 'confirmed', 'packing', 'out_for_delivery', 'delivered'] as DeliveryOrderStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  filterStatus === st ? 'bg-[#24CFA4] text-[#042A21]' : 'text-emerald-200/80 hover:text-white'
                }`}
              >
                {STATUS_LABELS[st]} ({orders.filter((o) => o.status === st).length})
              </button>
            ))}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-10 text-center text-xs text-emerald-200/60">
              এই ক্যাটাগরিতে কোনো হোম ডেলিভারি অর্ডার নেই।
            </div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((order) => {
                const waDigits = formatWhatsAppPhoneDigits(order.customerPhone);
                const waMsg = `আসসালামু আলাইকুম ${order.customerName}, আপনার অর্ডার নং ${order.orderNo} এর অবস্থা: ${STATUS_LABELS[order.status]}। — ইকবাল ফার্মেসী`;
                return (
                  <div
                    key={order.id}
                    className="bg-[#112620] border border-emerald-800/50 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-[#45EBBE] bg-[#153D32] px-2 py-0.5 rounded-lg">
                            {order.orderNo}
                          </span>
                          <span className="font-bold text-sm text-white">{order.customerName}</span>
                          <span className="font-mono text-xs text-emerald-200/80">{order.customerPhone}</span>
                        </div>
                        <div className="text-xs text-emerald-200/75 mt-1">
                          ঠিকানা: <span className="text-white">{order.deliveryAddress}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        <select
                          disabled={updatingId === order.id}
                          value={order.status}
                          onChange={(e) => handleStatusChange(order.id, e.target.value as DeliveryOrderStatus)}
                          className="px-2.5 py-1.5 rounded-xl bg-[#0A1915] border border-emerald-700/60 text-xs font-bold text-white focus:outline-none"
                        >
                          {Object.entries(STATUS_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        {waDigits && (
                          <a
                            href={getWhatsAppChatHref(waDigits, waMsg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WhatsApp
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="bg-[#0A1915] border border-emerald-800/40 rounded-xl p-3 text-xs text-emerald-100 whitespace-pre-line">
                      {order.requestedItemsText}
                      {order.notes && (
                        <div className="mt-1.5 text-[11px] text-emerald-300/75">নোট: {order.notes}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        {order.prescriptionImageDataUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewPrescription(order.prescriptionImageDataUrl || null)}
                            className="px-2.5 py-1.5 rounded-xl bg-[#0E241E] border border-emerald-700/50 text-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-[#45EBBE]" />
                            প্রেসক্রিপশন ছবি দেখুন
                          </button>
                        )}
                        {order.convertedInvoiceNo && (
                          <span className="text-[11px] font-mono text-[#45EBBE]">
                            POS ইনভয়েস: {order.convertedInvoiceNo}
                          </span>
                        )}
                      </div>

                      {order.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onConvertToPosSale(order)}
                          className="px-3.5 py-2 rounded-xl bg-[#24CFA4] hover:bg-[#1EC097] text-[#042A21] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          POS-এ বিক্রি করুন
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {previewPrescription && (
          <div className="fixed inset-0 z-60 bg-black/85 flex items-center justify-center p-4">
            <div className="bg-[#112620] border border-emerald-700 rounded-2xl max-w-lg w-full p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">সংযুক্ত প্রেসক্রিপশন ছবি</span>
                <button
                  type="button"
                  onClick={() => setPreviewPrescription(null)}
                  className="text-xs text-emerald-200 hover:text-white cursor-pointer"
                >
                  বন্ধ করুন ✕
                </button>
              </div>
              <img
                src={previewPrescription}
                alt="Prescription attachment"
                className="w-full max-h-[70vh] object-contain rounded-xl bg-black"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
